-- =============================================================================
-- Synchro Pulse — 0002 · Row Level Security
-- -----------------------------------------------------------------------------
-- Security model (HIPAA minimum-necessary):
--   * Hard tenant boundary: a user only reaches rows of centers where they are an
--     ACTIVE staff member. Anonymous users get nothing (no grants, no policies).
--   * Role gates: writes are restricted to the roles that own the matching
--     permission in src/lib/rbac.ts (e.g. only admin/doctor write encounters).
--   * `patients.sensitive` rows are hidden from non-clinical roles.
--   * audit_log is append-only and immutable, enforced at both the policy and
--     privilege layer (no UPDATE/DELETE grant).
--
-- Helper functions are SECURITY DEFINER with a locked search_path so the policies
-- that read `staff`/`role_assignments` do not recurse through RLS.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helper functions
-- -----------------------------------------------------------------------------

-- Active staff row id for the current user at a given center (NULL if none).
create or replace function synchro.current_staff_id(c_id uuid)
returns uuid
language sql
stable
security definer
set search_path = synchro, pg_temp
as $$
  select s.id
  from synchro.staff s
  where s.user_id = auth.uid()
    and s.center_id = c_id
    and s.active
  limit 1
$$;

-- Is the current user active staff at this center?
create or replace function synchro.is_center_staff(c_id uuid)
returns boolean
language sql
stable
security definer
set search_path = synchro, pg_temp
as $$
  select exists (
    select 1
    from synchro.staff s
    where s.user_id = auth.uid()
      and s.center_id = c_id
      and s.active
  )
$$;

-- Does the current user hold role `r` at this center?
create or replace function synchro.has_role(c_id uuid, r synchro.role_key)
returns boolean
language sql
stable
security definer
set search_path = synchro, pg_temp
as $$
  select exists (
    select 1
    from synchro.staff s
    join synchro.role_assignments ra on ra.staff_id = s.id
    where s.user_id = auth.uid()
      and s.center_id = c_id
      and s.active
      and ra.role = r
  )
$$;

-- Does the current user hold ANY of `roles` at this center?
create or replace function synchro.has_any_role(c_id uuid, roles synchro.role_key[])
returns boolean
language sql
stable
security definer
set search_path = synchro, pg_temp
as $$
  select exists (
    select 1
    from synchro.staff s
    join synchro.role_assignments ra on ra.staff_id = s.id
    where s.user_id = auth.uid()
      and s.center_id = c_id
      and s.active
      and ra.role = any(roles)
  )
$$;

-- Does the current user hold role `r` at ANY center? (for cross-center / global tables)
create or replace function synchro.has_role_any(r synchro.role_key)
returns boolean
language sql
stable
security definer
set search_path = synchro, pg_temp
as $$
  select exists (
    select 1
    from synchro.staff s
    join synchro.role_assignments ra on ra.staff_id = s.id
    where s.user_id = auth.uid()
      and s.active
      and ra.role = r
  )
$$;

-- Is the current user active staff anywhere? (for global reference catalogs)
create or replace function synchro.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = synchro, pg_temp
as $$
  select exists (
    select 1 from synchro.staff s where s.user_id = auth.uid() and s.active
  )
$$;

-- -----------------------------------------------------------------------------
-- Enable RLS on every table in the schema.
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  for t in
    select tablename from pg_tables where schemaname = 'synchro'
  loop
    execute format('alter table synchro.%I enable row level security', t);
  end loop;
end
$$;

-- =============================================================================
-- Identity / tenant
-- =============================================================================

-- centers --------------------------------------------------------------------
drop policy if exists centers_select on synchro.centers;
create policy centers_select on synchro.centers
  for select to authenticated
  using (synchro.is_center_staff(id));

drop policy if exists centers_insert on synchro.centers;
create policy centers_insert on synchro.centers
  for insert to authenticated
  with check (auth.uid() is not null);

drop policy if exists centers_update on synchro.centers;
create policy centers_update on synchro.centers
  for update to authenticated
  using (synchro.has_role(id, 'admin'))
  with check (synchro.has_role(id, 'admin'));

-- staff ----------------------------------------------------------------------
drop policy if exists staff_select on synchro.staff;
create policy staff_select on synchro.staff
  for select to authenticated
  using (user_id = auth.uid() or synchro.is_center_staff(center_id));

drop policy if exists staff_insert on synchro.staff;
create policy staff_insert on synchro.staff
  for insert to authenticated
  with check (synchro.has_role(center_id, 'admin'));

drop policy if exists staff_update on synchro.staff;
create policy staff_update on synchro.staff
  for update to authenticated
  using (synchro.has_role(center_id, 'admin') or user_id = auth.uid())
  with check (synchro.has_role(center_id, 'admin') or user_id = auth.uid());

drop policy if exists staff_delete on synchro.staff;
create policy staff_delete on synchro.staff
  for delete to authenticated
  using (synchro.has_role(center_id, 'admin'));

-- role_assignments -----------------------------------------------------------
drop policy if exists role_assignments_select on synchro.role_assignments;
create policy role_assignments_select on synchro.role_assignments
  for select to authenticated
  using (exists (
    select 1 from synchro.staff s
    where s.id = role_assignments.staff_id
      and (s.user_id = auth.uid() or synchro.is_center_staff(s.center_id))
  ));

drop policy if exists role_assignments_write on synchro.role_assignments;
create policy role_assignments_write on synchro.role_assignments
  for all to authenticated
  using (exists (
    select 1 from synchro.staff s
    where s.id = role_assignments.staff_id and synchro.has_role(s.center_id, 'admin')
  ))
  with check (exists (
    select 1 from synchro.staff s
    where s.id = role_assignments.staff_id and synchro.has_role(s.center_id, 'admin')
  ));

-- =============================================================================
-- Clinical core
-- =============================================================================

-- patients -------------------------------------------------------------------
drop policy if exists patients_select on synchro.patients;
create policy patients_select on synchro.patients
  for select to authenticated
  using (
    synchro.is_center_staff(center_id)
    and (not sensitive or synchro.has_any_role(center_id, array['admin','doctor','nurse']::synchro.role_key[]))
  );

drop policy if exists patients_insert on synchro.patients;
create policy patients_insert on synchro.patients
  for insert to authenticated
  with check (synchro.has_any_role(center_id, array['admin','doctor','nurse','receptionist']::synchro.role_key[]));

drop policy if exists patients_update on synchro.patients;
create policy patients_update on synchro.patients
  for update to authenticated
  using (synchro.has_any_role(center_id, array['admin','doctor','nurse','receptionist']::synchro.role_key[]))
  with check (synchro.has_any_role(center_id, array['admin','doctor','nurse','receptionist']::synchro.role_key[]));

drop policy if exists patients_delete on synchro.patients;
create policy patients_delete on synchro.patients
  for delete to authenticated
  using (synchro.has_role(center_id, 'admin'));

-- appointments ---------------------------------------------------------------
drop policy if exists appointments_select on synchro.appointments;
create policy appointments_select on synchro.appointments
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists appointments_write on synchro.appointments;
create policy appointments_write on synchro.appointments
  for all to authenticated
  using (synchro.has_any_role(center_id, array['admin','doctor','nurse','receptionist']::synchro.role_key[]))
  with check (synchro.has_any_role(center_id, array['admin','doctor','nurse','receptionist']::synchro.role_key[]));

-- encounters -----------------------------------------------------------------
drop policy if exists encounters_select on synchro.encounters;
create policy encounters_select on synchro.encounters
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists encounters_write on synchro.encounters;
create policy encounters_write on synchro.encounters
  for all to authenticated
  using (synchro.has_any_role(center_id, array['admin','doctor']::synchro.role_key[]))
  with check (synchro.has_any_role(center_id, array['admin','doctor']::synchro.role_key[]));

-- diagnoses ------------------------------------------------------------------
drop policy if exists diagnoses_select on synchro.diagnoses;
create policy diagnoses_select on synchro.diagnoses
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists diagnoses_write on synchro.diagnoses;
create policy diagnoses_write on synchro.diagnoses
  for all to authenticated
  using (synchro.has_any_role(center_id, array['admin','doctor']::synchro.role_key[]))
  with check (synchro.has_any_role(center_id, array['admin','doctor']::synchro.role_key[]));

-- vitals ---------------------------------------------------------------------
drop policy if exists vitals_select on synchro.vitals;
create policy vitals_select on synchro.vitals
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists vitals_write on synchro.vitals;
create policy vitals_write on synchro.vitals
  for all to authenticated
  using (synchro.has_any_role(center_id, array['admin','doctor','nurse']::synchro.role_key[]))
  with check (synchro.has_any_role(center_id, array['admin','doctor','nurse']::synchro.role_key[]));

-- =============================================================================
-- Diagnostics
-- =============================================================================

-- lab_orders -----------------------------------------------------------------
drop policy if exists lab_orders_select on synchro.lab_orders;
create policy lab_orders_select on synchro.lab_orders
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists lab_orders_insert on synchro.lab_orders;
create policy lab_orders_insert on synchro.lab_orders
  for insert to authenticated
  with check (synchro.has_any_role(center_id, array['admin','doctor','nurse']::synchro.role_key[]));

-- order edits + result entry (labs.result -> admin/lab_tech)
drop policy if exists lab_orders_update on synchro.lab_orders;
create policy lab_orders_update on synchro.lab_orders
  for update to authenticated
  using (synchro.has_any_role(center_id, array['admin','doctor','nurse','lab_tech']::synchro.role_key[]))
  with check (synchro.has_any_role(center_id, array['admin','doctor','nurse','lab_tech']::synchro.role_key[]));

drop policy if exists lab_orders_delete on synchro.lab_orders;
create policy lab_orders_delete on synchro.lab_orders
  for delete to authenticated
  using (synchro.has_role(center_id, 'admin'));

-- imaging_studies ------------------------------------------------------------
drop policy if exists imaging_studies_select on synchro.imaging_studies;
create policy imaging_studies_select on synchro.imaging_studies
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists imaging_studies_insert on synchro.imaging_studies;
create policy imaging_studies_insert on synchro.imaging_studies
  for insert to authenticated
  with check (synchro.has_any_role(center_id, array['admin','doctor']::synchro.role_key[]));

drop policy if exists imaging_studies_update on synchro.imaging_studies;
create policy imaging_studies_update on synchro.imaging_studies
  for update to authenticated
  using (synchro.has_any_role(center_id, array['admin','doctor','researcher']::synchro.role_key[]))
  with check (synchro.has_any_role(center_id, array['admin','doctor','researcher']::synchro.role_key[]));

drop policy if exists imaging_studies_delete on synchro.imaging_studies;
create policy imaging_studies_delete on synchro.imaging_studies
  for delete to authenticated
  using (synchro.has_role(center_id, 'admin'));

-- imaging_files (center reached via parent study) ----------------------------
drop policy if exists imaging_files_select on synchro.imaging_files;
create policy imaging_files_select on synchro.imaging_files
  for select to authenticated
  using (exists (
    select 1 from synchro.imaging_studies st
    where st.id = imaging_files.study_id and synchro.is_center_staff(st.center_id)
  ));

drop policy if exists imaging_files_write on synchro.imaging_files;
create policy imaging_files_write on synchro.imaging_files
  for all to authenticated
  using (exists (
    select 1 from synchro.imaging_studies st
    where st.id = imaging_files.study_id
      and synchro.has_any_role(st.center_id, array['admin','doctor']::synchro.role_key[])
  ))
  with check (exists (
    select 1 from synchro.imaging_studies st
    where st.id = imaging_files.study_id
      and synchro.has_any_role(st.center_id, array['admin','doctor']::synchro.role_key[])
  ));

-- imaging_annotations (imaging.annotate -> admin/doctor/researcher) -----------
drop policy if exists imaging_annotations_select on synchro.imaging_annotations;
create policy imaging_annotations_select on synchro.imaging_annotations
  for select to authenticated
  using (exists (
    select 1 from synchro.imaging_studies st
    where st.id = imaging_annotations.study_id and synchro.is_center_staff(st.center_id)
  ));

drop policy if exists imaging_annotations_write on synchro.imaging_annotations;
create policy imaging_annotations_write on synchro.imaging_annotations
  for all to authenticated
  using (exists (
    select 1 from synchro.imaging_studies st
    where st.id = imaging_annotations.study_id
      and synchro.has_any_role(st.center_id, array['admin','doctor','researcher']::synchro.role_key[])
  ))
  with check (exists (
    select 1 from synchro.imaging_studies st
    where st.id = imaging_annotations.study_id
      and synchro.has_any_role(st.center_id, array['admin','doctor','researcher']::synchro.role_key[])
  ));

-- =============================================================================
-- Operations
-- =============================================================================

-- prescriptions --------------------------------------------------------------
drop policy if exists prescriptions_select on synchro.prescriptions;
create policy prescriptions_select on synchro.prescriptions
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists prescriptions_write on synchro.prescriptions;
create policy prescriptions_write on synchro.prescriptions
  for all to authenticated
  using (synchro.has_any_role(center_id, array['admin','doctor']::synchro.role_key[]))
  with check (synchro.has_any_role(center_id, array['admin','doctor']::synchro.role_key[]));

-- pharmacy_inventory (pharmacy.manage -> admin/pharmacist) -------------------
drop policy if exists pharmacy_inventory_select on synchro.pharmacy_inventory;
create policy pharmacy_inventory_select on synchro.pharmacy_inventory
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists pharmacy_inventory_write on synchro.pharmacy_inventory;
create policy pharmacy_inventory_write on synchro.pharmacy_inventory
  for all to authenticated
  using (synchro.has_any_role(center_id, array['admin','pharmacist']::synchro.role_key[]))
  with check (synchro.has_any_role(center_id, array['admin','pharmacist']::synchro.role_key[]));

-- pharmacy_dispenses (pharmacy.dispense -> admin/pharmacist) ------------------
drop policy if exists pharmacy_dispenses_select on synchro.pharmacy_dispenses;
create policy pharmacy_dispenses_select on synchro.pharmacy_dispenses
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists pharmacy_dispenses_insert on synchro.pharmacy_dispenses;
create policy pharmacy_dispenses_insert on synchro.pharmacy_dispenses
  for insert to authenticated
  with check (synchro.has_any_role(center_id, array['admin','pharmacist']::synchro.role_key[]));

drop policy if exists pharmacy_dispenses_modify on synchro.pharmacy_dispenses;
create policy pharmacy_dispenses_modify on synchro.pharmacy_dispenses
  for update to authenticated
  using (synchro.has_role(center_id, 'admin'))
  with check (synchro.has_role(center_id, 'admin'));

drop policy if exists pharmacy_dispenses_delete on synchro.pharmacy_dispenses;
create policy pharmacy_dispenses_delete on synchro.pharmacy_dispenses
  for delete to authenticated
  using (synchro.has_role(center_id, 'admin'));

-- invoices (billing.read -> admin/billing/receptionist; write -> admin/billing)
drop policy if exists invoices_select on synchro.invoices;
create policy invoices_select on synchro.invoices
  for select to authenticated
  using (synchro.has_any_role(center_id, array['admin','billing','receptionist']::synchro.role_key[]));

drop policy if exists invoices_write on synchro.invoices;
create policy invoices_write on synchro.invoices
  for all to authenticated
  using (synchro.has_any_role(center_id, array['admin','billing']::synchro.role_key[]))
  with check (synchro.has_any_role(center_id, array['admin','billing']::synchro.role_key[]));

-- invoice_items (center reached via parent invoice) --------------------------
drop policy if exists invoice_items_select on synchro.invoice_items;
create policy invoice_items_select on synchro.invoice_items
  for select to authenticated
  using (exists (
    select 1 from synchro.invoices i
    where i.id = invoice_items.invoice_id
      and synchro.has_any_role(i.center_id, array['admin','billing','receptionist']::synchro.role_key[])
  ));

drop policy if exists invoice_items_write on synchro.invoice_items;
create policy invoice_items_write on synchro.invoice_items
  for all to authenticated
  using (exists (
    select 1 from synchro.invoices i
    where i.id = invoice_items.invoice_id
      and synchro.has_any_role(i.center_id, array['admin','billing']::synchro.role_key[])
  ))
  with check (exists (
    select 1 from synchro.invoices i
    where i.id = invoice_items.invoice_id
      and synchro.has_any_role(i.center_id, array['admin','billing']::synchro.role_key[])
  ));

-- payments -------------------------------------------------------------------
drop policy if exists payments_select on synchro.payments;
create policy payments_select on synchro.payments
  for select to authenticated
  using (center_id is not null and synchro.has_any_role(center_id, array['admin','billing','receptionist']::synchro.role_key[]));

drop policy if exists payments_insert on synchro.payments;
create policy payments_insert on synchro.payments
  for insert to authenticated
  with check (center_id is not null and synchro.has_any_role(center_id, array['admin','billing']::synchro.role_key[]));

drop policy if exists payments_modify on synchro.payments;
create policy payments_modify on synchro.payments
  for update to authenticated
  using (synchro.has_role(center_id, 'admin'))
  with check (synchro.has_role(center_id, 'admin'));

drop policy if exists payments_delete on synchro.payments;
create policy payments_delete on synchro.payments
  for delete to authenticated
  using (synchro.has_role(center_id, 'admin'));

-- =============================================================================
-- Immunizations
-- =============================================================================

-- vaccine_lots (immunizations.manage -> admin) ------------------------------
drop policy if exists vaccine_lots_select on synchro.vaccine_lots;
create policy vaccine_lots_select on synchro.vaccine_lots
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists vaccine_lots_write on synchro.vaccine_lots;
create policy vaccine_lots_write on synchro.vaccine_lots
  for all to authenticated
  using (synchro.has_role(center_id, 'admin'))
  with check (synchro.has_role(center_id, 'admin'));

-- immunizations (immunizations.administer -> admin/doctor/nurse) -------------
drop policy if exists immunizations_select on synchro.immunizations;
create policy immunizations_select on synchro.immunizations
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists immunizations_write on synchro.immunizations;
create policy immunizations_write on synchro.immunizations
  for all to authenticated
  using (synchro.has_any_role(center_id, array['admin','doctor','nurse']::synchro.role_key[]))
  with check (synchro.has_any_role(center_id, array['admin','doctor','nurse']::synchro.role_key[]));

-- medication_administrations (mar.administer -> admin/doctor/nurse) ----------
drop policy if exists mar_select on synchro.medication_administrations;
create policy mar_select on synchro.medication_administrations
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists mar_write on synchro.medication_administrations;
create policy mar_write on synchro.medication_administrations
  for all to authenticated
  using (synchro.has_any_role(center_id, array['admin','doctor','nurse']::synchro.role_key[]))
  with check (synchro.has_any_role(center_id, array['admin','doctor','nurse']::synchro.role_key[]));

-- encounter_attachments ------------------------------------------------------
drop policy if exists encounter_attachments_select on synchro.encounter_attachments;
create policy encounter_attachments_select on synchro.encounter_attachments
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists encounter_attachments_insert on synchro.encounter_attachments;
create policy encounter_attachments_insert on synchro.encounter_attachments
  for insert to authenticated
  with check (synchro.has_any_role(center_id, array['admin','doctor','nurse']::synchro.role_key[]));

drop policy if exists encounter_attachments_modify on synchro.encounter_attachments;
create policy encounter_attachments_modify on synchro.encounter_attachments
  for update to authenticated
  using (synchro.has_role(center_id, 'admin'))
  with check (synchro.has_role(center_id, 'admin'));

drop policy if exists encounter_attachments_delete on synchro.encounter_attachments;
create policy encounter_attachments_delete on synchro.encounter_attachments
  for delete to authenticated
  using (synchro.has_role(center_id, 'admin') or uploaded_by = synchro.current_staff_id(center_id));

-- =============================================================================
-- Intelligence — surveillance & AI Data Lake
-- =============================================================================

-- surveillance_signals (surveillance.read -> admin/doctor/researcher) --------
drop policy if exists surveillance_select on synchro.surveillance_signals;
create policy surveillance_select on synchro.surveillance_signals
  for select to authenticated
  using (synchro.is_center_staff(center_id)
         and synchro.has_any_role(center_id, array['admin','doctor','researcher']::synchro.role_key[]));

drop policy if exists surveillance_write on synchro.surveillance_signals;
create policy surveillance_write on synchro.surveillance_signals
  for all to authenticated
  using (synchro.has_role(center_id, 'admin'))
  with check (synchro.has_role(center_id, 'admin'));

-- ai_datasets (global research artifact; ai.read / ai.curate) ----------------
drop policy if exists ai_datasets_select on synchro.ai_datasets;
create policy ai_datasets_select on synchro.ai_datasets
  for select to authenticated
  using (synchro.has_role_any('admin') or synchro.has_role_any('doctor') or synchro.has_role_any('researcher'));

drop policy if exists ai_datasets_write on synchro.ai_datasets;
create policy ai_datasets_write on synchro.ai_datasets
  for all to authenticated
  using (synchro.has_role_any('admin') or synchro.has_role_any('researcher'))
  with check (synchro.has_role_any('admin') or synchro.has_role_any('researcher'));

-- ai_dataset_items -----------------------------------------------------------
drop policy if exists ai_dataset_items_select on synchro.ai_dataset_items;
create policy ai_dataset_items_select on synchro.ai_dataset_items
  for select to authenticated
  using (synchro.has_role_any('admin') or synchro.has_role_any('doctor') or synchro.has_role_any('researcher'));

drop policy if exists ai_dataset_items_write on synchro.ai_dataset_items;
create policy ai_dataset_items_write on synchro.ai_dataset_items
  for all to authenticated
  using (synchro.has_role_any('admin') or synchro.has_role_any('researcher'))
  with check (synchro.has_role_any('admin') or synchro.has_role_any('researcher'));

-- ai_dataset_versions --------------------------------------------------------
drop policy if exists ai_dataset_versions_select on synchro.ai_dataset_versions;
create policy ai_dataset_versions_select on synchro.ai_dataset_versions
  for select to authenticated
  using (synchro.has_role_any('admin') or synchro.has_role_any('doctor') or synchro.has_role_any('researcher'));

drop policy if exists ai_dataset_versions_write on synchro.ai_dataset_versions;
create policy ai_dataset_versions_write on synchro.ai_dataset_versions
  for all to authenticated
  using (synchro.has_role_any('admin') or synchro.has_role_any('researcher'))
  with check (synchro.has_role_any('admin') or synchro.has_role_any('researcher'));

-- ai_dataset_version_items ---------------------------------------------------
drop policy if exists ai_dataset_version_items_select on synchro.ai_dataset_version_items;
create policy ai_dataset_version_items_select on synchro.ai_dataset_version_items
  for select to authenticated
  using (synchro.has_role_any('admin') or synchro.has_role_any('doctor') or synchro.has_role_any('researcher'));

drop policy if exists ai_dataset_version_items_write on synchro.ai_dataset_version_items;
create policy ai_dataset_version_items_write on synchro.ai_dataset_version_items
  for all to authenticated
  using (synchro.has_role_any('admin') or synchro.has_role_any('researcher'))
  with check (synchro.has_role_any('admin') or synchro.has_role_any('researcher'));

-- patient_date_shifts (de-id pipeline; bound to the patient's center) --------
drop policy if exists patient_date_shifts_select on synchro.patient_date_shifts;
create policy patient_date_shifts_select on synchro.patient_date_shifts
  for select to authenticated
  using (exists (
    select 1 from synchro.patients p
    where p.id = patient_date_shifts.patient_id and synchro.is_center_staff(p.center_id)
  ));

drop policy if exists patient_date_shifts_insert on synchro.patient_date_shifts;
create policy patient_date_shifts_insert on synchro.patient_date_shifts
  for insert to authenticated
  with check (exists (
    select 1 from synchro.patients p
    where p.id = patient_date_shifts.patient_id
      and synchro.has_any_role(p.center_id, array['admin','doctor','researcher']::synchro.role_key[])
  ));

drop policy if exists patient_date_shifts_modify on synchro.patient_date_shifts;
create policy patient_date_shifts_modify on synchro.patient_date_shifts
  for update to authenticated
  using (exists (
    select 1 from synchro.patients p
    where p.id = patient_date_shifts.patient_id and synchro.has_role(p.center_id, 'admin')
  ))
  with check (exists (
    select 1 from synchro.patients p
    where p.id = patient_date_shifts.patient_id and synchro.has_role(p.center_id, 'admin')
  ));

-- ai_consent_revocations -----------------------------------------------------
drop policy if exists ai_consent_revocations_select on synchro.ai_consent_revocations;
create policy ai_consent_revocations_select on synchro.ai_consent_revocations
  for select to authenticated
  using (synchro.is_center_staff(center_id));

drop policy if exists ai_consent_revocations_insert on synchro.ai_consent_revocations;
create policy ai_consent_revocations_insert on synchro.ai_consent_revocations
  for insert to authenticated
  with check (synchro.has_any_role(center_id, array['admin','doctor','researcher']::synchro.role_key[]));

drop policy if exists ai_consent_revocations_modify on synchro.ai_consent_revocations;
create policy ai_consent_revocations_modify on synchro.ai_consent_revocations
  for update to authenticated
  using (synchro.has_role(center_id, 'admin'))
  with check (synchro.has_role(center_id, 'admin'));

-- =============================================================================
-- Global reference catalogs (lab_tests, medications, vaccines)
--   readable by any active staff; writable only by admins (any center).
-- =============================================================================
drop policy if exists lab_tests_select on synchro.lab_tests;
create policy lab_tests_select on synchro.lab_tests
  for select to authenticated using (synchro.is_active_staff());
drop policy if exists lab_tests_write on synchro.lab_tests;
create policy lab_tests_write on synchro.lab_tests
  for all to authenticated using (synchro.has_role_any('admin')) with check (synchro.has_role_any('admin'));

drop policy if exists medications_select on synchro.medications;
create policy medications_select on synchro.medications
  for select to authenticated using (synchro.is_active_staff());
drop policy if exists medications_write on synchro.medications;
create policy medications_write on synchro.medications
  for all to authenticated using (synchro.has_role_any('admin')) with check (synchro.has_role_any('admin'));

drop policy if exists vaccines_select on synchro.vaccines;
create policy vaccines_select on synchro.vaccines
  for select to authenticated using (synchro.is_active_staff());
drop policy if exists vaccines_write on synchro.vaccines;
create policy vaccines_write on synchro.vaccines
  for all to authenticated using (synchro.has_role_any('admin')) with check (synchro.has_role_any('admin'));

-- =============================================================================
-- Audit log — append-only & immutable
--   SELECT: center admins (audit.read) or the acting user's own rows.
--   INSERT: any authenticated user, only for themselves and centers they belong to.
--   UPDATE/DELETE: no policy + no privilege  ->  impossible.
-- =============================================================================
drop policy if exists audit_log_select on synchro.audit_log;
create policy audit_log_select on synchro.audit_log
  for select to authenticated
  using (
    user_id = auth.uid()
    or (center_id is not null and synchro.has_role(center_id, 'admin'))
  );

drop policy if exists audit_log_insert on synchro.audit_log;
create policy audit_log_insert on synchro.audit_log
  for insert to authenticated
  with check (
    auth.uid() is not null
    and user_id = auth.uid()
    and (center_id is null or synchro.is_center_staff(center_id))
  );

-- =============================================================================
-- Privileges
--   * authenticated: gated by RLS above (anon gets nothing).
--   * service_role: BYPASSRLS in Supabase — used by admin/server routes.
-- =============================================================================
grant usage on schema synchro to authenticated, service_role;

grant select, insert, update, delete on all tables in schema synchro to authenticated;
-- audit_log is append-only: strip mutation privileges entirely.
revoke update, delete on synchro.audit_log from authenticated;

grant all on all tables in schema synchro to service_role;

grant execute on all functions in schema synchro to authenticated, service_role;

-- Future-proof default privileges for objects created later in this schema.
alter default privileges in schema synchro grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema synchro grant all on tables to service_role;
alter default privileges in schema synchro grant execute on functions to authenticated, service_role;

-- =============================================================================
-- Expose `synchro` to the PostgREST data API (so supabase-js `.schema('synchro')`
-- / db.schema='synchro' calls resolve). Mirrors Dashboard → API → Exposed schemas
-- in a reproducible way. Adjust the list if other schemas are already exposed.
-- =============================================================================
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    execute 'alter role authenticator set pgrst.db_schemas = ''public, graphql_public, synchro''';
    perform pg_notify('pgrst', 'reload config');
  end if;
end
$$;
