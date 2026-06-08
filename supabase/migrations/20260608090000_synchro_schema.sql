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
