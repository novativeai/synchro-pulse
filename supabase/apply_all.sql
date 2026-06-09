-- Synchro Pulse — combined migrations (run once, in order). Generated for the Supabase SQL editor.

-- =============================================================================
-- Synchro Pulse — 0001 · Schema, enums, tables, indexes, triggers
-- -----------------------------------------------------------------------------
-- Reverse-engineered from src/lib/database.types.ts (the hand-maintained mirror
-- of the `synchro` schema) and the queries executed across the app modules.
-- Everything lives in the dedicated `synchro` schema. RLS is added in 0002.
--
-- Reproducible: re-runnable (IF NOT EXISTS / idempotent enum + trigger creation).
-- =============================================================================

create schema if not exists synchro;

-- gen_random_uuid() lives in pgcrypto on older PG; harmless if already present.
create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- Enums (mirror of the TS union types). Created idempotently.
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'gender' and n.nspname = 'synchro') then
    create type synchro.gender as enum ('male', 'female', 'other', 'unknown');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'blood_type' and n.nspname = 'synchro') then
    create type synchro.blood_type as enum ('A+','A-','B+','B-','AB+','AB-','O+','O-','unknown');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'appointment_status' and n.nspname = 'synchro') then
    create type synchro.appointment_status as enum ('scheduled','checked_in','in_progress','completed','cancelled','no_show');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'encounter_status' and n.nspname = 'synchro') then
    create type synchro.encounter_status as enum ('draft','in_progress','signed','amended');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'lab_status' and n.nspname = 'synchro') then
    create type synchro.lab_status as enum ('ordered','collected','in_progress','resulted','cancelled');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'imaging_modality' and n.nspname = 'synchro') then
    create type synchro.imaging_modality as enum ('xray','ct','mri','ultrasound','mammogram','pet','fluoroscopy','other');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'imaging_status' and n.nspname = 'synchro') then
    create type synchro.imaging_status as enum ('ordered','acquired','read','finalized');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'imaging_priority' and n.nspname = 'synchro') then
    create type synchro.imaging_priority as enum ('routine','urgent','stat');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'prescription_status' and n.nspname = 'synchro') then
    create type synchro.prescription_status as enum ('active','completed','discontinued','refilled');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'invoice_status' and n.nspname = 'synchro') then
    create type synchro.invoice_status as enum ('draft','sent','paid','partial','overdue','void');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'role_key' and n.nspname = 'synchro') then
    create type synchro.role_key as enum ('admin','doctor','nurse','lab_tech','pharmacist','receptionist','billing','researcher','viewer');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'center_type' and n.nspname = 'synchro') then
    create type synchro.center_type as enum ('hospital','clinic','lab','imaging_center','pharmacy');
  end if;
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'administration_status' and n.nspname = 'synchro') then
    create type synchro.administration_status as enum ('given','held','refused','missed');
  end if;
end
$$;

-- -----------------------------------------------------------------------------
-- Shared trigger: keep updated_at fresh.
-- -----------------------------------------------------------------------------
create or replace function synchro.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end
$$;

-- =============================================================================
-- Identity / tenant
-- =============================================================================
create table if not exists synchro.centers (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  type               synchro.center_type not null default 'clinic',
  city               text,
  region             text,
  country            text,
  phone              text,
  email              text,
  timezone           text not null default 'UTC',
  ai_consent_default boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create table if not exists synchro.staff (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  center_id      uuid not null references synchro.centers (id) on delete cascade,
  full_name      text not null,
  initials       text not null,
  email          text not null,
  phone          text,
  title          text,
  specialty      text,
  license_number text,
  color          text not null default '#3b82f6',
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (center_id, user_id)
);
create index if not exists staff_user_id_idx   on synchro.staff (user_id);
create index if not exists staff_center_id_idx on synchro.staff (center_id);

create table if not exists synchro.role_assignments (
  staff_id    uuid not null references synchro.staff (id) on delete cascade,
  role        synchro.role_key not null,
  assigned_at timestamptz not null default now(),
  primary key (staff_id, role)
);

-- =============================================================================
-- Clinical core
-- =============================================================================
create table if not exists synchro.patients (
  id                      uuid primary key default gen_random_uuid(),
  center_id               uuid not null references synchro.centers (id) on delete cascade,
  mrn                     text not null,
  first_name              text not null,
  last_name               text not null,
  initials                text,
  date_of_birth           date,
  gender                  synchro.gender not null default 'unknown',
  blood_type              synchro.blood_type not null default 'unknown',
  email                   text,
  phone                   text,
  address_line            text,
  city                    text,
  region                  text,
  country                 text,
  postal_code             text,
  emergency_contact_name  text,
  emergency_contact_phone text,
  insurance_provider      text,
  insurance_id            text,
  allergies               text[] not null default '{}',
  chronic_conditions      text[] not null default '{}',
  primary_doctor_id       uuid references synchro.staff (id) on delete set null,
  ai_consent              boolean not null default false,
  notes                   text,
  deceased                boolean not null default false,
  deceased_at             timestamptz,
  cause_of_death          text,
  sensitive               boolean not null default false,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),
  unique (center_id, mrn)
);
create index if not exists patients_center_id_idx        on synchro.patients (center_id);
create index if not exists patients_primary_doctor_idx   on synchro.patients (primary_doctor_id);

create table if not exists synchro.appointments (
  id           uuid primary key default gen_random_uuid(),
  center_id    uuid not null references synchro.centers (id) on delete cascade,
  patient_id   uuid not null references synchro.patients (id) on delete cascade,
  provider_id  uuid references synchro.staff (id) on delete set null,
  scheduled_at timestamptz not null,
  duration_min integer not null default 30,
  reason       text,
  status       synchro.appointment_status not null default 'scheduled',
  room         text,
  notes        text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists appointments_center_idx    on synchro.appointments (center_id);
create index if not exists appointments_patient_idx   on synchro.appointments (patient_id);
create index if not exists appointments_scheduled_idx on synchro.appointments (scheduled_at);

create table if not exists synchro.encounters (
  id              uuid primary key default gen_random_uuid(),
  center_id       uuid not null references synchro.centers (id) on delete cascade,
  patient_id      uuid not null references synchro.patients (id) on delete cascade,
  appointment_id  uuid references synchro.appointments (id) on delete set null,
  provider_id     uuid references synchro.staff (id) on delete set null,
  encounter_date  timestamptz not null default now(),
  chief_complaint text,
  subjective      text,
  objective       text,
  assessment      text,
  plan            text,
  status          synchro.encounter_status not null default 'draft',
  signed_at       timestamptz,
  signed_by       uuid references synchro.staff (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists encounters_center_idx  on synchro.encounters (center_id);
create index if not exists encounters_patient_idx on synchro.encounters (patient_id);

create table if not exists synchro.diagnoses (
  id           uuid primary key default gen_random_uuid(),
  encounter_id uuid not null references synchro.encounters (id) on delete cascade,
  center_id    uuid not null references synchro.centers (id) on delete cascade,
  patient_id   uuid not null references synchro.patients (id) on delete cascade,
  icd10_code   text not null,
  description  text not null,
  is_primary   boolean not null default false,
  onset_date   date,
  created_at   timestamptz not null default now()
);
create index if not exists diagnoses_encounter_idx on synchro.diagnoses (encounter_id);
create index if not exists diagnoses_patient_idx   on synchro.diagnoses (patient_id);
create index if not exists diagnoses_icd10_idx      on synchro.diagnoses (icd10_code);

create table if not exists synchro.vitals (
  id               uuid primary key default gen_random_uuid(),
  center_id        uuid not null references synchro.centers (id) on delete cascade,
  patient_id       uuid not null references synchro.patients (id) on delete cascade,
  encounter_id     uuid references synchro.encounters (id) on delete set null,
  recorded_at      timestamptz not null default now(),
  recorded_by      uuid references synchro.staff (id) on delete set null,
  bp_systolic      integer,
  bp_diastolic     integer,
  heart_rate       integer,
  spo2             integer,
  temperature      numeric(4,1),
  respiratory_rate integer,
  weight_kg        numeric(6,2),
  height_cm        numeric(5,1),
  pain_score       integer,
  notes            text
);
create index if not exists vitals_patient_idx  on synchro.vitals (patient_id);
create index if not exists vitals_recorded_idx on synchro.vitals (recorded_at);

-- =============================================================================
-- Diagnostics — labs & imaging
-- =============================================================================
create table if not exists synchro.lab_tests (
  code     text primary key,
  name     text not null,
  unit     text,
  ref_low  numeric,
  ref_high numeric,
  category text
);

create table if not exists synchro.lab_orders (
  id            uuid primary key default gen_random_uuid(),
  center_id     uuid not null references synchro.centers (id) on delete cascade,
  patient_id    uuid not null references synchro.patients (id) on delete cascade,
  encounter_id  uuid references synchro.encounters (id) on delete set null,
  ordered_by    uuid references synchro.staff (id) on delete set null,
  test_code     text references synchro.lab_tests (code) on delete set null,
  priority      text not null default 'routine',
  status        synchro.lab_status not null default 'ordered',
  ordered_at    timestamptz not null default now(),
  resulted_at   timestamptz,
  resulted_by   uuid references synchro.staff (id) on delete set null,
  value         numeric,
  value_text    text,
  unit          text,
  abnormal_flag text,
  notes         text
);
create index if not exists lab_orders_patient_idx   on synchro.lab_orders (patient_id);
create index if not exists lab_orders_test_code_idx on synchro.lab_orders (test_code);
create index if not exists lab_orders_center_idx    on synchro.lab_orders (center_id);

create table if not exists synchro.imaging_studies (
  id                     uuid primary key default gen_random_uuid(),
  center_id              uuid not null references synchro.centers (id) on delete cascade,
  patient_id             uuid not null references synchro.patients (id) on delete cascade,
  encounter_id           uuid references synchro.encounters (id) on delete set null,
  ordered_by             uuid references synchro.staff (id) on delete set null,
  modality               synchro.imaging_modality not null,
  body_part              text,
  indication             text,
  status                 synchro.imaging_status not null default 'ordered',
  priority               synchro.imaging_priority not null default 'routine',
  assigned_to            uuid references synchro.staff (id) on delete set null,
  acquired_at            timestamptz,
  read_by                uuid references synchro.staff (id) on delete set null,
  report                 text,
  ai_findings            jsonb,
  ai_confidence          numeric,
  ai_model_version       text,
  consented_for_training boolean not null default false,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index if not exists imaging_studies_patient_idx on synchro.imaging_studies (patient_id);
create index if not exists imaging_studies_center_idx  on synchro.imaging_studies (center_id);

create table if not exists synchro.imaging_files (
  id           uuid primary key default gen_random_uuid(),
  study_id     uuid not null references synchro.imaging_studies (id) on delete cascade,
  storage_path text not null,
  file_name    text not null,
  mime_type    text,
  size_bytes   bigint,
  is_primary   boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists imaging_files_study_idx on synchro.imaging_files (study_id);

create table if not exists synchro.imaging_annotations (
  id           uuid primary key default gen_random_uuid(),
  study_id     uuid not null references synchro.imaging_studies (id) on delete cascade,
  annotator_id uuid references synchro.staff (id) on delete set null,
  label        text not null,
  confidence   numeric not null default 1,
  bbox         jsonb,
  notes        text,
  created_at   timestamptz not null default now()
);
create index if not exists imaging_annotations_study_idx on synchro.imaging_annotations (study_id);

-- =============================================================================
-- Operations — medications, prescriptions, MAR, pharmacy, billing
-- =============================================================================
create table if not exists synchro.medications (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  generic_name text,
  form         text,
  strength     text,
  route        text,
  category     text,
  controlled   boolean not null default false
);

create table if not exists synchro.prescriptions (
  id              uuid primary key default gen_random_uuid(),
  center_id       uuid not null references synchro.centers (id) on delete cascade,
  patient_id      uuid not null references synchro.patients (id) on delete cascade,
  encounter_id    uuid references synchro.encounters (id) on delete set null,
  prescribed_by   uuid references synchro.staff (id) on delete set null,
  medication_id   uuid references synchro.medications (id) on delete set null,
  dose            text not null,
  frequency       text not null,
  duration_days   integer,
  quantity        integer,
  refills_allowed integer not null default 0,
  refills_used    integer not null default 0,
  status          synchro.prescription_status not null default 'active',
  instructions    text,
  prescribed_at   timestamptz not null default now(),
  ends_at         timestamptz
);
create index if not exists prescriptions_patient_idx    on synchro.prescriptions (patient_id);
create index if not exists prescriptions_center_idx     on synchro.prescriptions (center_id);
create index if not exists prescriptions_medication_idx on synchro.prescriptions (medication_id);

create table if not exists synchro.pharmacy_inventory (
  id            uuid primary key default gen_random_uuid(),
  center_id     uuid not null references synchro.centers (id) on delete cascade,
  medication_id uuid references synchro.medications (id) on delete set null,
  stock_count   integer not null default 0,
  reorder_level integer not null default 0,
  unit_cost     numeric(12,2),
  unit_price    numeric(12,2),
  expires_at    date,
  updated_at    timestamptz not null default now()
);
create index if not exists pharmacy_inventory_center_idx on synchro.pharmacy_inventory (center_id);

create table if not exists synchro.pharmacy_dispenses (
  id              uuid primary key default gen_random_uuid(),
  center_id       uuid not null references synchro.centers (id) on delete cascade,
  prescription_id uuid references synchro.prescriptions (id) on delete set null,
  patient_id      uuid references synchro.patients (id) on delete set null,
  dispensed_by    uuid references synchro.staff (id) on delete set null,
  witnessed_by    uuid references synchro.staff (id) on delete set null,
  medication_id   uuid references synchro.medications (id) on delete set null,
  quantity        integer not null,
  dispensed_at    timestamptz not null default now(),
  dea_log_number  text
);
create index if not exists pharmacy_dispenses_center_idx on synchro.pharmacy_dispenses (center_id);

create table if not exists synchro.invoices (
  id                uuid primary key default gen_random_uuid(),
  center_id         uuid not null references synchro.centers (id) on delete cascade,
  patient_id        uuid references synchro.patients (id) on delete set null,
  encounter_id      uuid references synchro.encounters (id) on delete set null,
  invoice_number    text not null,
  status            synchro.invoice_status not null default 'draft',
  subtotal          numeric(12,2) not null default 0,
  tax               numeric(12,2) not null default 0,
  total             numeric(12,2) not null default 0,
  amount_paid       numeric(12,2) not null default 0,
  insurance_covered numeric(12,2) not null default 0,
  due_date          date,
  issued_at         timestamptz not null default now(),
  unique (center_id, invoice_number)
);
create index if not exists invoices_center_idx  on synchro.invoices (center_id);
create index if not exists invoices_patient_idx on synchro.invoices (patient_id);

create table if not exists synchro.invoice_items (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references synchro.invoices (id) on delete cascade,
  description text not null,
  quantity    integer not null default 1,
  unit_price  numeric(12,2) not null,
  total       numeric(12,2) not null,
  cpt_code    text
);
create index if not exists invoice_items_invoice_idx on synchro.invoice_items (invoice_id);

create table if not exists synchro.payments (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid references synchro.invoices (id) on delete set null,
  center_id   uuid references synchro.centers (id) on delete cascade,
  amount      numeric(12,2) not null,
  method      text,
  reference   text,
  received_at timestamptz not null default now()
);
create index if not exists payments_invoice_idx on synchro.payments (invoice_id);
create index if not exists payments_center_idx  on synchro.payments (center_id);

-- =============================================================================
-- Immunizations
-- =============================================================================
create table if not exists synchro.vaccines (
  id             uuid primary key default gen_random_uuid(),
  cvx_code       text not null,
  name           text not null,
  short_name     text,
  manufacturer   text,
  vaccine_group  text,
  schedule_doses integer not null default 1,
  min_age_months integer not null default 0,
  max_age_months integer,
  routes         text[] not null default '{}',
  notes          text,
  unique (cvx_code)
);

create table if not exists synchro.vaccine_lots (
  id              uuid primary key default gen_random_uuid(),
  center_id       uuid not null references synchro.centers (id) on delete cascade,
  vaccine_id      uuid not null references synchro.vaccines (id) on delete cascade,
  lot_number      text not null,
  expires_at      date,
  doses_remaining integer not null default 0,
  doses_initial   integer not null default 0,
  unit_cost       numeric(12,2),
  received_at     timestamptz
);
create index if not exists vaccine_lots_center_idx  on synchro.vaccine_lots (center_id);
create index if not exists vaccine_lots_vaccine_idx on synchro.vaccine_lots (vaccine_id);

create table if not exists synchro.immunizations (
  id               uuid primary key default gen_random_uuid(),
  center_id        uuid not null references synchro.centers (id) on delete cascade,
  patient_id       uuid not null references synchro.patients (id) on delete cascade,
  vaccine_id       uuid not null references synchro.vaccines (id) on delete restrict,
  lot_id           uuid references synchro.vaccine_lots (id) on delete set null,
  encounter_id     uuid references synchro.encounters (id) on delete set null,
  administered_by  uuid references synchro.staff (id) on delete set null,
  administered_at  timestamptz not null default now(),
  dose_number      integer not null default 1,
  route            text not null default 'IM',
  site             text,
  adverse_reaction text,
  notes            text,
  created_at       timestamptz not null default now()
);
create index if not exists immunizations_patient_idx on synchro.immunizations (patient_id);
create index if not exists immunizations_vaccine_idx on synchro.immunizations (vaccine_id);
create index if not exists immunizations_center_idx  on synchro.immunizations (center_id);

create table if not exists synchro.medication_administrations (
  id              uuid primary key default gen_random_uuid(),
  center_id       uuid not null references synchro.centers (id) on delete cascade,
  patient_id      uuid not null references synchro.patients (id) on delete cascade,
  prescription_id uuid references synchro.prescriptions (id) on delete set null,
  encounter_id    uuid references synchro.encounters (id) on delete set null,
  administered_by uuid references synchro.staff (id) on delete set null,
  witnessed_by    uuid references synchro.staff (id) on delete set null,
  scheduled_at    timestamptz,
  administered_at timestamptz,
  status          synchro.administration_status not null default 'given',
  dose_given      text,
  route           text,
  site            text,
  reason_held     text,
  notes           text,
  created_at      timestamptz not null default now()
);
create index if not exists mar_patient_idx      on synchro.medication_administrations (patient_id);
create index if not exists mar_center_idx       on synchro.medication_administrations (center_id);
create index if not exists mar_prescription_idx on synchro.medication_administrations (prescription_id);

create table if not exists synchro.encounter_attachments (
  id           uuid primary key default gen_random_uuid(),
  encounter_id uuid not null references synchro.encounters (id) on delete cascade,
  center_id    uuid not null references synchro.centers (id) on delete cascade,
  uploaded_by  uuid references synchro.staff (id) on delete set null,
  storage_path text not null,
  file_name    text not null,
  mime_type    text,
  size_bytes   bigint,
  kind         text not null default 'document',
  notes        text,
  created_at   timestamptz not null default now()
);
create index if not exists encounter_attachments_encounter_idx on synchro.encounter_attachments (encounter_id);
create index if not exists encounter_attachments_center_idx    on synchro.encounter_attachments (center_id);

-- =============================================================================
-- Intelligence — surveillance & AI Data Lake
-- =============================================================================
create table if not exists synchro.surveillance_signals (
  id          uuid primary key default gen_random_uuid(),
  center_id   uuid not null references synchro.centers (id) on delete cascade,
  icd10_code  text not null,
  icd10_label text,
  case_date   date not null,
  region      text,
  age_band    text,
  count       integer not null default 1
);
create index if not exists surveillance_center_idx on synchro.surveillance_signals (center_id);
create index if not exists surveillance_date_idx   on synchro.surveillance_signals (case_date);

create table if not exists synchro.ai_datasets (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  description       text,
  purpose           text,
  modalities        text[] not null default '{}',
  status            text not null default 'draft',
  item_count        integer not null default 0,
  cohort_query      jsonb,
  source_types      text[] not null default '{}',
  frozen_version_id uuid,
  created_at        timestamptz not null default now(),
  created_by        uuid references synchro.staff (id) on delete set null
);

create table if not exists synchro.ai_dataset_items (
  id          uuid primary key default gen_random_uuid(),
  dataset_id  uuid not null references synchro.ai_datasets (id) on delete cascade,
  source_type text not null,
  source_id   uuid not null,
  center_id   uuid not null references synchro.centers (id) on delete cascade,
  added_at    timestamptz not null default now(),
  unique (dataset_id, source_type, source_id)
);
create index if not exists ai_dataset_items_dataset_idx on synchro.ai_dataset_items (dataset_id);
create index if not exists ai_dataset_items_center_idx  on synchro.ai_dataset_items (center_id);

create table if not exists synchro.ai_dataset_versions (
  id            uuid primary key default gen_random_uuid(),
  dataset_id    uuid not null references synchro.ai_datasets (id) on delete cascade,
  version_label text not null,
  item_count    integer not null default 0,
  manifest_hash text,
  split_seed    text,
  frozen_by     uuid references synchro.staff (id) on delete set null,
  frozen_at     timestamptz not null default now(),
  notes         text
);
create index if not exists ai_dataset_versions_dataset_idx on synchro.ai_dataset_versions (dataset_id);

-- frozen_version_id points at an immutable version snapshot (added after the
-- versions table exists to avoid an ordering cycle).
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'ai_datasets_frozen_version_id_fkey'
  ) then
    alter table synchro.ai_datasets
      add constraint ai_datasets_frozen_version_id_fkey
      foreign key (frozen_version_id)
      references synchro.ai_dataset_versions (id) on delete set null;
  end if;
end
$$;

create table if not exists synchro.ai_dataset_version_items (
  id          uuid primary key default gen_random_uuid(),
  version_id  uuid not null references synchro.ai_dataset_versions (id) on delete cascade,
  source_type text not null,
  source_id   uuid not null,
  center_id   uuid not null references synchro.centers (id) on delete cascade,
  patient_id  uuid,
  split       text
);
create index if not exists ai_dataset_version_items_version_idx on synchro.ai_dataset_version_items (version_id);
create index if not exists ai_dataset_version_items_patient_idx on synchro.ai_dataset_version_items (patient_id);

-- Per-patient consistent date shift (±365d) used by the de-identification pipeline.
create table if not exists synchro.patient_date_shifts (
  patient_id uuid primary key references synchro.patients (id) on delete cascade,
  shift_days integer not null,
  created_at timestamptz not null default now()
);

create table if not exists synchro.ai_consent_revocations (
  id                  uuid primary key default gen_random_uuid(),
  patient_id          uuid not null references synchro.patients (id) on delete cascade,
  center_id           uuid not null references synchro.centers (id) on delete cascade,
  revoked_at          timestamptz not null default now(),
  revoked_by          uuid references synchro.staff (id) on delete set null,
  reason              text,
  affected_dataset_ids uuid[] not null default '{}',
  affected_version_ids uuid[] not null default '{}'
);
create index if not exists ai_consent_revocations_patient_idx on synchro.ai_consent_revocations (patient_id);
create index if not exists ai_consent_revocations_center_idx  on synchro.ai_consent_revocations (center_id);

-- =============================================================================
-- Admin — immutable audit trail
-- =============================================================================
create table if not exists synchro.audit_log (
  id          bigint generated always as identity primary key,
  user_id     uuid,
  staff_id    uuid references synchro.staff (id) on delete set null,
  center_id   uuid references synchro.centers (id) on delete set null,
  action      text not null,
  entity      text not null,
  entity_id   text,
  metadata    jsonb,
  ip          text,
  ua          text,
  occurred_at timestamptz not null default now()
);
create index if not exists audit_log_center_idx   on synchro.audit_log (center_id);
create index if not exists audit_log_occurred_idx on synchro.audit_log (occurred_at);
create index if not exists audit_log_entity_idx   on synchro.audit_log (entity, entity_id);

-- -----------------------------------------------------------------------------
-- updated_at triggers
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
  tables text[] := array[
    'centers','staff','patients','appointments','encounters',
    'imaging_studies','pharmacy_inventory'
  ];
begin
  foreach t in array tables loop
    execute format('drop trigger if exists touch_updated_at on synchro.%I', t);
    execute format(
      'create trigger touch_updated_at before update on synchro.%I
         for each row execute function synchro.touch_updated_at()', t);
  end loop;
end
$$;

-- ============ 0002 RLS ============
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

-- ============ 0003 SEED ============
-- =============================================================================
-- Synchro Pulse — 0003 · Reference catalog seed (global, no PHI, no center)
-- -----------------------------------------------------------------------------
-- Populates the shared lookup tables the UI reads from: lab tests, a starter
-- formulary, and the core CVX vaccine catalog. Idempotent — safe to re-run.
-- Center-scoped clinical data is created by the application, not seeded here.
-- =============================================================================

-- Lab tests (code = LOINC) ---------------------------------------------------
insert into synchro.lab_tests (code, name, unit, ref_low, ref_high, category) values
  ('718-7',   'Hemoglobin',                 'g/dL',    13.5, 17.5, 'Hematology'),
  ('4544-3',  'Hematocrit',                 '%',       38.8, 50.0, 'Hematology'),
  ('6690-2',  'Leukocytes (WBC)',           '10*3/uL', 4.5,  11.0, 'Hematology'),
  ('777-3',   'Platelets',                  '10*3/uL', 150,  400,  'Hematology'),
  ('2345-7',  'Glucose',                    'mg/dL',   70,   99,   'Chemistry'),
  ('2160-0',  'Creatinine',                 'mg/dL',   0.7,  1.3,  'Chemistry'),
  ('3094-0',  'Urea nitrogen (BUN)',        'mg/dL',   7,    20,   'Chemistry'),
  ('2951-2',  'Sodium',                     'mmol/L',  135,  145,  'Chemistry'),
  ('2823-3',  'Potassium',                  'mmol/L',  3.5,  5.1,  'Chemistry'),
  ('2075-0',  'Chloride',                   'mmol/L',  98,   107,  'Chemistry'),
  ('1920-8',  'Aspartate aminotransferase', 'U/L',     10,   40,   'Liver'),
  ('1742-6',  'Alanine aminotransferase',   'U/L',     7,    56,   'Liver'),
  ('2093-3',  'Cholesterol, total',         'mg/dL',   0,    200,  'Lipids'),
  ('2571-8',  'Triglycerides',              'mg/dL',   0,    150,  'Lipids'),
  ('4548-4',  'Hemoglobin A1c',             '%',       4.0,  5.6,  'Endocrine'),
  ('3016-3',  'Thyroid stimulating hormone','mIU/L',   0.4,  4.0,  'Endocrine'),
  ('1988-5',  'C-reactive protein',         'mg/L',    0,    5,    'Inflammation'),
  ('2160-0B', 'Troponin I',                 'ng/mL',   0,    0.04, 'Cardiac')
on conflict (code) do nothing;

-- Vaccines (cvx_code = CDC CVX) ----------------------------------------------
insert into synchro.vaccines (cvx_code, name, short_name, vaccine_group, schedule_doses, min_age_months, max_age_months, routes) values
  ('08',  'Hepatitis B, pediatric',            'HepB',    'Hepatitis B',  3, 0,   216,  array['IM']),
  ('20',  'DTaP',                              'DTaP',    'DTaP',         5, 2,   84,   array['IM']),
  ('10',  'Inactivated poliovirus (IPV)',      'IPV',     'Polio',        4, 2,   216,  array['IM','SC']),
  ('03',  'MMR',                               'MMR',     'MMR',          2, 12,  null, array['SC']),
  ('21',  'Varicella',                         'VAR',     'Varicella',    2, 12,  null, array['SC']),
  ('83',  'Hepatitis A, pediatric/adolescent', 'HepA',    'Hepatitis A',  2, 12,  216,  array['IM']),
  ('48',  'Hib (PRP-T)',                       'Hib',     'Hib',          4, 2,   60,   array['IM']),
  ('133', 'Pneumococcal conjugate PCV13',      'PCV13',   'Pneumococcal', 4, 2,   null, array['IM']),
  ('116', 'Rotavirus, pentavalent',           'RV5',     'Rotavirus',    3, 2,   8,    array['PO']),
  ('150', 'Influenza, quadrivalent injectable','IIV4',    'Influenza',    1, 6,   null, array['IM']),
  ('208', 'COVID-19 mRNA',                     'COVID-19','COVID-19',     2, 6,   null, array['IM']),
  ('115', 'Tdap',                              'Tdap',    'Tdap',         1, 132, null, array['IM']),
  ('62',  'HPV9',                              'HPV9',    'HPV',          3, 108, 312,  array['IM']),
  ('114', 'Meningococcal MCV4',                'MCV4',    'Meningococcal',2, 132, null, array['IM'])
on conflict (cvx_code) do nothing;

-- Starter formulary — only when the catalog is empty (no natural unique key).
insert into synchro.medications (name, generic_name, form, strength, route, category, controlled)
select * from (values
  ('Amoxicillin',       'amoxicillin',          'capsule', '500 mg', 'PO', 'Antibiotic',      false),
  ('Azithromycin',      'azithromycin',         'tablet',  '250 mg', 'PO', 'Antibiotic',      false),
  ('Lisinopril',        'lisinopril',           'tablet',  '10 mg',  'PO', 'Antihypertensive',false),
  ('Amlodipine',        'amlodipine',           'tablet',  '5 mg',   'PO', 'Antihypertensive',false),
  ('Metformin',         'metformin',            'tablet',  '500 mg', 'PO', 'Antidiabetic',    false),
  ('Atorvastatin',      'atorvastatin',         'tablet',  '20 mg',  'PO', 'Statin',          false),
  ('Levothyroxine',     'levothyroxine',        'tablet',  '50 mcg', 'PO', 'Thyroid',         false),
  ('Albuterol',         'albuterol',            'inhaler', '90 mcg', 'INH','Bronchodilator',  false),
  ('Omeprazole',        'omeprazole',           'capsule', '20 mg',  'PO', 'PPI',             false),
  ('Ibuprofen',         'ibuprofen',            'tablet',  '400 mg', 'PO', 'NSAID',           false),
  ('Acetaminophen',     'acetaminophen',        'tablet',  '500 mg', 'PO', 'Analgesic',       false),
  ('Prednisone',        'prednisone',           'tablet',  '10 mg',  'PO', 'Corticosteroid',  false),
  ('Insulin glargine',  'insulin glargine',     'vial',    '100 U/mL','SC','Insulin',         false),
  ('Ondansetron',       'ondansetron',          'tablet',  '4 mg',   'PO', 'Antiemetic',      false),
  ('Morphine sulfate',  'morphine',             'vial',    '10 mg/mL','IV','Opioid analgesic', true),
  ('Oxycodone',         'oxycodone',            'tablet',  '5 mg',   'PO', 'Opioid analgesic', true),
  ('Lorazepam',         'lorazepam',            'tablet',  '1 mg',   'PO', 'Benzodiazepine',   true),
  ('Fentanyl',          'fentanyl',             'patch',   '25 mcg/h','TD','Opioid analgesic', true)
) as m(name, generic_name, form, strength, route, category, controlled)
where not exists (select 1 from synchro.medications);
