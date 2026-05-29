// Synchro Pulse — DB schema types (manually maintained; mirror of `synchro` schema in halo-crm Postgres).
// Format follows the supabase-js generator: each table has Row / Insert / Update / Relationships.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Gender = 'male' | 'female' | 'other' | 'unknown';
export type BloodType = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'unknown';
export type AppointmentStatus = 'scheduled' | 'checked_in' | 'in_progress' | 'completed' | 'cancelled' | 'no_show';
export type EncounterStatus = 'draft' | 'in_progress' | 'signed' | 'amended';
export type LabStatus = 'ordered' | 'collected' | 'in_progress' | 'resulted' | 'cancelled';
export type ImagingModality = 'xray' | 'ct' | 'mri' | 'ultrasound' | 'mammogram' | 'pet' | 'fluoroscopy' | 'other';
export type ImagingStatus = 'ordered' | 'acquired' | 'read' | 'finalized';
export type PrescriptionStatus = 'active' | 'completed' | 'discontinued' | 'refilled';
export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'partial' | 'overdue' | 'void';
export type RoleKey = 'admin' | 'doctor' | 'nurse' | 'lab_tech' | 'pharmacist' | 'receptionist' | 'billing' | 'researcher' | 'viewer';
export type CenterType = 'hospital' | 'clinic' | 'lab' | 'imaging_center' | 'pharmacy';
export type AdministrationStatus = 'given' | 'held' | 'refused' | 'missed';
export type ImagingPriority = 'routine' | 'urgent' | 'stat';

export type Database = {
  __InternalSupabase: { PostgrestVersion: '14.5' };
  synchro: {
    Tables: {
      centers: {
        Row: {
          id: string;
          name: string;
          type: CenterType;
          city: string | null;
          region: string | null;
          country: string | null;
          phone: string | null;
          email: string | null;
          timezone: string;
          ai_consent_default: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          type?: CenterType;
          city?: string | null;
          region?: string | null;
          country?: string | null;
          phone?: string | null;
          email?: string | null;
          timezone?: string;
          ai_consent_default?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          type?: CenterType;
          city?: string | null;
          region?: string | null;
          country?: string | null;
          phone?: string | null;
          email?: string | null;
          timezone?: string;
          ai_consent_default?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      staff: {
        Row: {
          id: string;
          user_id: string;
          center_id: string;
          full_name: string;
          initials: string;
          email: string;
          phone: string | null;
          title: string | null;
          specialty: string | null;
          license_number: string | null;
          color: string;
          active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          center_id: string;
          full_name: string;
          initials: string;
          email: string;
          phone?: string | null;
          title?: string | null;
          specialty?: string | null;
          license_number?: string | null;
          color?: string;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          full_name?: string;
          initials?: string;
          email?: string;
          phone?: string | null;
          title?: string | null;
          specialty?: string | null;
          license_number?: string | null;
          color?: string;
          active?: boolean;
          updated_at?: string;
        };
        Relationships: [];
      };
      role_assignments: {
        Row: { staff_id: string; role: RoleKey; assigned_at: string };
        Insert: { staff_id: string; role: RoleKey; assigned_at?: string };
        Update: { staff_id?: string; role?: RoleKey; assigned_at?: string };
        Relationships: [];
      };
      patients: {
        Row: {
          id: string;
          center_id: string;
          mrn: string;
          first_name: string;
          last_name: string;
          initials: string | null;
          date_of_birth: string | null;
          gender: Gender;
          blood_type: BloodType;
          email: string | null;
          phone: string | null;
          address_line: string | null;
          city: string | null;
          region: string | null;
          country: string | null;
          postal_code: string | null;
          emergency_contact_name: string | null;
          emergency_contact_phone: string | null;
          insurance_provider: string | null;
          insurance_id: string | null;
          allergies: string[];
          chronic_conditions: string[];
          primary_doctor_id: string | null;
          ai_consent: boolean;
          notes: string | null;
          deceased: boolean;
          deceased_at: string | null;
          cause_of_death: string | null;
          sensitive: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          center_id: string;
          mrn: string;
          first_name: string;
          last_name: string;
          initials?: string | null;
          date_of_birth?: string | null;
          gender?: Gender;
          blood_type?: BloodType;
          email?: string | null;
          phone?: string | null;
          address_line?: string | null;
          city?: string | null;
          region?: string | null;
          country?: string | null;
          postal_code?: string | null;
          emergency_contact_name?: string | null;
          emergency_contact_phone?: string | null;
          insurance_provider?: string | null;
          insurance_id?: string | null;
          allergies?: string[];
          chronic_conditions?: string[];
          primary_doctor_id?: string | null;
          ai_consent?: boolean;
          notes?: string | null;
          deceased?: boolean;
          deceased_at?: string | null;
          cause_of_death?: string | null;
          sensitive?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['synchro']['Tables']['patients']['Insert']>;
        Relationships: [];
      };
      appointments: {
        Row: {
          id: string;
          center_id: string;
          patient_id: string;
          provider_id: string | null;
          scheduled_at: string;
          duration_min: number;
          reason: string | null;
          status: AppointmentStatus;
          room: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          center_id: string;
          patient_id: string;
          provider_id?: string | null;
          scheduled_at: string;
          duration_min?: number;
          reason?: string | null;
          status?: AppointmentStatus;
          room?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['synchro']['Tables']['appointments']['Insert']>;
        Relationships: [
          { foreignKeyName: 'appointments_patient_id_fkey'; columns: ['patient_id']; isOneToOne: false; referencedRelation: 'patients'; referencedColumns: ['id'] },
          { foreignKeyName: 'appointments_provider_id_fkey'; columns: ['provider_id']; isOneToOne: false; referencedRelation: 'staff'; referencedColumns: ['id'] },
        ];
      };
      encounters: {
        Row: {
          id: string;
          center_id: string;
          patient_id: string;
          appointment_id: string | null;
          provider_id: string | null;
          encounter_date: string;
          chief_complaint: string | null;
          subjective: string | null;
          objective: string | null;
          assessment: string | null;
          plan: string | null;
          status: EncounterStatus;
          signed_at: string | null;
          signed_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          center_id: string;
          patient_id: string;
          appointment_id?: string | null;
          provider_id?: string | null;
          encounter_date?: string;
          chief_complaint?: string | null;
          subjective?: string | null;
          objective?: string | null;
          assessment?: string | null;
          plan?: string | null;
          status?: EncounterStatus;
          signed_at?: string | null;
          signed_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['synchro']['Tables']['encounters']['Insert']>;
        Relationships: [
          { foreignKeyName: 'encounters_patient_id_fkey'; columns: ['patient_id']; isOneToOne: false; referencedRelation: 'patients'; referencedColumns: ['id'] },
          { foreignKeyName: 'encounters_provider_id_fkey'; columns: ['provider_id']; isOneToOne: false; referencedRelation: 'staff'; referencedColumns: ['id'] },
        ];
      };
      diagnoses: {
        Row: {
          id: string;
          encounter_id: string;
          center_id: string;
          patient_id: string;
          icd10_code: string;
          description: string;
          is_primary: boolean;
          onset_date: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          encounter_id: string;
          center_id: string;
          patient_id: string;
          icd10_code: string;
          description: string;
          is_primary?: boolean;
          onset_date?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['synchro']['Tables']['diagnoses']['Insert']>;
        Relationships: [];
      };
      vitals: {
        Row: {
          id: string;
          center_id: string;
          patient_id: string;
          encounter_id: string | null;
          recorded_at: string;
          recorded_by: string | null;
          bp_systolic: number | null;
          bp_diastolic: number | null;
          heart_rate: number | null;
          spo2: number | null;
          temperature: number | null;
          respiratory_rate: number | null;
          weight_kg: number | null;
          height_cm: number | null;
          pain_score: number | null;
          notes: string | null;
        };
        Insert: {
          id?: string;
          center_id: string;
          patient_id: string;
          encounter_id?: string | null;
          recorded_at?: string;
          recorded_by?: string | null;
          bp_systolic?: number | null;
          bp_diastolic?: number | null;
          heart_rate?: number | null;
          spo2?: number | null;
          temperature?: number | null;
          respiratory_rate?: number | null;
          weight_kg?: number | null;
          height_cm?: number | null;
          pain_score?: number | null;
          notes?: string | null;
        };
        Update: Partial<Database['synchro']['Tables']['vitals']['Insert']>;
        Relationships: [
          { foreignKeyName: 'vitals_patient_id_fkey'; columns: ['patient_id']; isOneToOne: false; referencedRelation: 'patients'; referencedColumns: ['id'] },
        ];
      };
      lab_tests: {
        Row: { code: string; name: string; unit: string | null; ref_low: number | null; ref_high: number | null; category: string | null };
        Insert: { code: string; name: string; unit?: string | null; ref_low?: number | null; ref_high?: number | null; category?: string | null };
        Update: Partial<Database['synchro']['Tables']['lab_tests']['Insert']>;
        Relationships: [];
      };
      lab_orders: {
        Row: {
          id: string;
          center_id: string;
          patient_id: string;
          encounter_id: string | null;
          ordered_by: string | null;
          test_code: string | null;
          priority: string;
          status: LabStatus;
          ordered_at: string;
          resulted_at: string | null;
          resulted_by: string | null;
          value: number | null;
          value_text: string | null;
          unit: string | null;
          abnormal_flag: string | null;
          notes: string | null;
        };
        Insert: {
          id?: string;
          center_id: string;
          patient_id: string;
          encounter_id?: string | null;
          ordered_by?: string | null;
          test_code?: string | null;
          priority?: string;
          status?: LabStatus;
          ordered_at?: string;
          resulted_at?: string | null;
          resulted_by?: string | null;
          value?: number | null;
          value_text?: string | null;
          unit?: string | null;
          abnormal_flag?: string | null;
          notes?: string | null;
        };
        Update: Partial<Database['synchro']['Tables']['lab_orders']['Insert']>;
        Relationships: [
          { foreignKeyName: 'lab_orders_patient_id_fkey'; columns: ['patient_id']; isOneToOne: false; referencedRelation: 'patients'; referencedColumns: ['id'] },
          { foreignKeyName: 'lab_orders_test_code_fkey'; columns: ['test_code']; isOneToOne: false; referencedRelation: 'lab_tests'; referencedColumns: ['code'] },
        ];
      };
      imaging_studies: {
        Row: {
          id: string;
          center_id: string;
          patient_id: string;
          encounter_id: string | null;
          ordered_by: string | null;
          modality: ImagingModality;
          body_part: string | null;
          indication: string | null;
          status: ImagingStatus;
          priority: ImagingPriority;
          assigned_to: string | null;
          acquired_at: string | null;
          read_by: string | null;
          report: string | null;
          ai_findings: Json | null;
          ai_confidence: number | null;
          ai_model_version: string | null;
          consented_for_training: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          center_id: string;
          patient_id: string;
          encounter_id?: string | null;
          ordered_by?: string | null;
          modality: ImagingModality;
          body_part?: string | null;
          indication?: string | null;
          status?: ImagingStatus;
          priority?: ImagingPriority;
          assigned_to?: string | null;
          acquired_at?: string | null;
          read_by?: string | null;
          report?: string | null;
          ai_findings?: Json | null;
          ai_confidence?: number | null;
          ai_model_version?: string | null;
          consented_for_training?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['synchro']['Tables']['imaging_studies']['Insert']>;
        Relationships: [
          { foreignKeyName: 'imaging_studies_patient_id_fkey'; columns: ['patient_id']; isOneToOne: false; referencedRelation: 'patients'; referencedColumns: ['id'] },
          { foreignKeyName: 'imaging_studies_assigned_to_fkey'; columns: ['assigned_to']; isOneToOne: false; referencedRelation: 'staff'; referencedColumns: ['id'] },
        ];
      };
      imaging_files: {
        Row: { id: string; study_id: string; storage_path: string; file_name: string; mime_type: string | null; size_bytes: number | null; is_primary: boolean; created_at: string };
        Insert: { id?: string; study_id: string; storage_path: string; file_name: string; mime_type?: string | null; size_bytes?: number | null; is_primary?: boolean; created_at?: string };
        Update: Partial<Database['synchro']['Tables']['imaging_files']['Insert']>;
        Relationships: [];
      };
      imaging_annotations: {
        Row: { id: string; study_id: string; annotator_id: string | null; label: string; confidence: number; bbox: Json | null; notes: string | null; created_at: string };
        Insert: { id?: string; study_id: string; annotator_id?: string | null; label: string; confidence?: number; bbox?: Json | null; notes?: string | null; created_at?: string };
        Update: Partial<Database['synchro']['Tables']['imaging_annotations']['Insert']>;
        Relationships: [];
      };
      medications: {
        Row: { id: string; name: string; generic_name: string | null; form: string | null; strength: string | null; route: string | null; category: string | null; controlled: boolean };
        Insert: { id?: string; name: string; generic_name?: string | null; form?: string | null; strength?: string | null; route?: string | null; category?: string | null; controlled?: boolean };
        Update: Partial<Database['synchro']['Tables']['medications']['Insert']>;
        Relationships: [];
      };
      prescriptions: {
        Row: {
          id: string;
          center_id: string;
          patient_id: string;
          encounter_id: string | null;
          prescribed_by: string | null;
          medication_id: string | null;
          dose: string;
          frequency: string;
          duration_days: number | null;
          quantity: number | null;
          refills_allowed: number;
          refills_used: number;
          status: PrescriptionStatus;
          instructions: string | null;
          prescribed_at: string;
          ends_at: string | null;
        };
        Insert: {
          id?: string;
          center_id: string;
          patient_id: string;
          encounter_id?: string | null;
          prescribed_by?: string | null;
          medication_id?: string | null;
          dose: string;
          frequency: string;
          duration_days?: number | null;
          quantity?: number | null;
          refills_allowed?: number;
          refills_used?: number;
          status?: PrescriptionStatus;
          instructions?: string | null;
          prescribed_at?: string;
          ends_at?: string | null;
        };
        Update: Partial<Database['synchro']['Tables']['prescriptions']['Insert']>;
        Relationships: [
          { foreignKeyName: 'prescriptions_patient_id_fkey'; columns: ['patient_id']; isOneToOne: false; referencedRelation: 'patients'; referencedColumns: ['id'] },
          { foreignKeyName: 'prescriptions_medication_id_fkey'; columns: ['medication_id']; isOneToOne: false; referencedRelation: 'medications'; referencedColumns: ['id'] },
        ];
      };
      pharmacy_inventory: {
        Row: { id: string; center_id: string; medication_id: string | null; stock_count: number; reorder_level: number; unit_cost: number | null; unit_price: number | null; expires_at: string | null; updated_at: string };
        Insert: { id?: string; center_id: string; medication_id?: string | null; stock_count?: number; reorder_level?: number; unit_cost?: number | null; unit_price?: number | null; expires_at?: string | null; updated_at?: string };
        Update: Partial<Database['synchro']['Tables']['pharmacy_inventory']['Insert']>;
        Relationships: [
          { foreignKeyName: 'pharmacy_inventory_medication_id_fkey'; columns: ['medication_id']; isOneToOne: false; referencedRelation: 'medications'; referencedColumns: ['id'] },
        ];
      };
      pharmacy_dispenses: {
        Row: { id: string; center_id: string; prescription_id: string | null; patient_id: string | null; dispensed_by: string | null; witnessed_by: string | null; medication_id: string | null; quantity: number; dispensed_at: string; dea_log_number: string | null };
        Insert: { id?: string; center_id: string; prescription_id?: string | null; patient_id?: string | null; dispensed_by?: string | null; witnessed_by?: string | null; medication_id?: string | null; quantity: number; dispensed_at?: string; dea_log_number?: string | null };
        Update: Partial<Database['synchro']['Tables']['pharmacy_dispenses']['Insert']>;
        Relationships: [
          { foreignKeyName: 'pharmacy_dispenses_medication_id_fkey'; columns: ['medication_id']; isOneToOne: false; referencedRelation: 'medications'; referencedColumns: ['id'] },
        ];
      };
      invoices: {
        Row: {
          id: string;
          center_id: string;
          patient_id: string | null;
          encounter_id: string | null;
          invoice_number: string;
          status: InvoiceStatus;
          subtotal: number;
          tax: number;
          total: number;
          amount_paid: number;
          insurance_covered: number;
          due_date: string | null;
          issued_at: string;
        };
        Insert: {
          id?: string;
          center_id: string;
          patient_id?: string | null;
          encounter_id?: string | null;
          invoice_number: string;
          status?: InvoiceStatus;
          subtotal?: number;
          tax?: number;
          total?: number;
          amount_paid?: number;
          insurance_covered?: number;
          due_date?: string | null;
          issued_at?: string;
        };
        Update: Partial<Database['synchro']['Tables']['invoices']['Insert']>;
        Relationships: [
          { foreignKeyName: 'invoices_patient_id_fkey'; columns: ['patient_id']; isOneToOne: false; referencedRelation: 'patients'; referencedColumns: ['id'] },
        ];
      };
      invoice_items: {
        Row: { id: string; invoice_id: string; description: string; quantity: number; unit_price: number; total: number; cpt_code: string | null };
        Insert: { id?: string; invoice_id: string; description: string; quantity?: number; unit_price: number; total: number; cpt_code?: string | null };
        Update: Partial<Database['synchro']['Tables']['invoice_items']['Insert']>;
        Relationships: [];
      };
      payments: {
        Row: { id: string; invoice_id: string | null; center_id: string | null; amount: number; method: string | null; reference: string | null; received_at: string };
        Insert: { id?: string; invoice_id?: string | null; center_id?: string | null; amount: number; method?: string | null; reference?: string | null; received_at?: string };
        Update: Partial<Database['synchro']['Tables']['payments']['Insert']>;
        Relationships: [];
      };
      ai_datasets: {
        Row: { id: string; name: string; description: string | null; purpose: string | null; modalities: string[]; status: string; item_count: number; cohort_query: Json | null; source_types: string[]; frozen_version_id: string | null; created_at: string; created_by: string | null };
        Insert: { id?: string; name: string; description?: string | null; purpose?: string | null; modalities?: string[]; status?: string; item_count?: number; cohort_query?: Json | null; source_types?: string[]; frozen_version_id?: string | null; created_at?: string; created_by?: string | null };
        Update: Partial<Database['synchro']['Tables']['ai_datasets']['Insert']>;
        Relationships: [];
      };
      ai_dataset_items: {
        Row: { id: string; dataset_id: string; source_type: string; source_id: string; center_id: string; added_at: string };
        Insert: { id?: string; dataset_id: string; source_type: string; source_id: string; center_id: string; added_at?: string };
        Update: Partial<Database['synchro']['Tables']['ai_dataset_items']['Insert']>;
        Relationships: [];
      };
      ai_dataset_versions: {
        Row: { id: string; dataset_id: string; version_label: string; item_count: number; manifest_hash: string | null; split_seed: string | null; frozen_by: string | null; frozen_at: string; notes: string | null };
        Insert: { id?: string; dataset_id: string; version_label: string; item_count?: number; manifest_hash?: string | null; split_seed?: string | null; frozen_by?: string | null; frozen_at?: string; notes?: string | null };
        Update: Partial<Database['synchro']['Tables']['ai_dataset_versions']['Insert']>;
        Relationships: [];
      };
      ai_dataset_version_items: {
        Row: { id: string; version_id: string; source_type: string; source_id: string; center_id: string; patient_id: string | null; split: string | null };
        Insert: { id?: string; version_id: string; source_type: string; source_id: string; center_id: string; patient_id?: string | null; split?: string | null };
        Update: Partial<Database['synchro']['Tables']['ai_dataset_version_items']['Insert']>;
        Relationships: [];
      };
      patient_date_shifts: {
        Row: { patient_id: string; shift_days: number; created_at: string };
        Insert: { patient_id: string; shift_days: number; created_at?: string };
        Update: Partial<Database['synchro']['Tables']['patient_date_shifts']['Insert']>;
        Relationships: [];
      };
      ai_consent_revocations: {
        Row: { id: string; patient_id: string; center_id: string; revoked_at: string; revoked_by: string | null; reason: string | null; affected_dataset_ids: string[]; affected_version_ids: string[] };
        Insert: { id?: string; patient_id: string; center_id: string; revoked_at?: string; revoked_by?: string | null; reason?: string | null; affected_dataset_ids?: string[]; affected_version_ids?: string[] };
        Update: Partial<Database['synchro']['Tables']['ai_consent_revocations']['Insert']>;
        Relationships: [];
      };
      surveillance_signals: {
        Row: { id: string; center_id: string; icd10_code: string; icd10_label: string | null; case_date: string; region: string | null; age_band: string | null; count: number };
        Insert: { id?: string; center_id: string; icd10_code: string; icd10_label?: string | null; case_date: string; region?: string | null; age_band?: string | null; count?: number };
        Update: Partial<Database['synchro']['Tables']['surveillance_signals']['Insert']>;
        Relationships: [];
      };
      audit_log: {
        Row: { id: number; user_id: string | null; staff_id: string | null; center_id: string | null; action: string; entity: string; entity_id: string | null; metadata: Json | null; ip: string | null; ua: string | null; occurred_at: string };
        Insert: { id?: number; user_id?: string | null; staff_id?: string | null; center_id?: string | null; action: string; entity: string; entity_id?: string | null; metadata?: Json | null; ip?: string | null; ua?: string | null; occurred_at?: string };
        Update: Partial<Database['synchro']['Tables']['audit_log']['Insert']>;
        Relationships: [];
      };
      vaccines: {
        Row: { id: string; cvx_code: string; name: string; short_name: string | null; manufacturer: string | null; vaccine_group: string | null; schedule_doses: number; min_age_months: number; max_age_months: number | null; routes: string[]; notes: string | null };
        Insert: { id?: string; cvx_code: string; name: string; short_name?: string | null; manufacturer?: string | null; vaccine_group?: string | null; schedule_doses?: number; min_age_months?: number; max_age_months?: number | null; routes?: string[]; notes?: string | null };
        Update: Partial<Database['synchro']['Tables']['vaccines']['Insert']>;
        Relationships: [];
      };
      vaccine_lots: {
        Row: { id: string; center_id: string; vaccine_id: string; lot_number: string; expires_at: string | null; doses_remaining: number; doses_initial: number; unit_cost: number | null; received_at: string | null };
        Insert: { id?: string; center_id: string; vaccine_id: string; lot_number: string; expires_at?: string | null; doses_remaining?: number; doses_initial?: number; unit_cost?: number | null; received_at?: string | null };
        Update: Partial<Database['synchro']['Tables']['vaccine_lots']['Insert']>;
        Relationships: [
          { foreignKeyName: 'vaccine_lots_vaccine_id_fkey'; columns: ['vaccine_id']; isOneToOne: false; referencedRelation: 'vaccines'; referencedColumns: ['id'] },
        ];
      };
      immunizations: {
        Row: { id: string; center_id: string; patient_id: string; vaccine_id: string; lot_id: string | null; encounter_id: string | null; administered_by: string | null; administered_at: string; dose_number: number; route: string; site: string | null; adverse_reaction: string | null; notes: string | null; created_at: string };
        Insert: { id?: string; center_id: string; patient_id: string; vaccine_id: string; lot_id?: string | null; encounter_id?: string | null; administered_by?: string | null; administered_at?: string; dose_number?: number; route?: string; site?: string | null; adverse_reaction?: string | null; notes?: string | null; created_at?: string };
        Update: Partial<Database['synchro']['Tables']['immunizations']['Insert']>;
        Relationships: [
          { foreignKeyName: 'immunizations_patient_id_fkey'; columns: ['patient_id']; isOneToOne: false; referencedRelation: 'patients'; referencedColumns: ['id'] },
          { foreignKeyName: 'immunizations_vaccine_id_fkey'; columns: ['vaccine_id']; isOneToOne: false; referencedRelation: 'vaccines'; referencedColumns: ['id'] },
          { foreignKeyName: 'immunizations_lot_id_fkey'; columns: ['lot_id']; isOneToOne: false; referencedRelation: 'vaccine_lots'; referencedColumns: ['id'] },
        ];
      };
      medication_administrations: {
        Row: { id: string; center_id: string; patient_id: string; prescription_id: string | null; encounter_id: string | null; administered_by: string | null; witnessed_by: string | null; scheduled_at: string | null; administered_at: string | null; status: AdministrationStatus; dose_given: string | null; route: string | null; site: string | null; reason_held: string | null; notes: string | null; created_at: string };
        Insert: { id?: string; center_id: string; patient_id: string; prescription_id?: string | null; encounter_id?: string | null; administered_by?: string | null; witnessed_by?: string | null; scheduled_at?: string | null; administered_at?: string | null; status?: AdministrationStatus; dose_given?: string | null; route?: string | null; site?: string | null; reason_held?: string | null; notes?: string | null; created_at?: string };
        Update: Partial<Database['synchro']['Tables']['medication_administrations']['Insert']>;
        Relationships: [
          { foreignKeyName: 'mar_prescription_id_fkey'; columns: ['prescription_id']; isOneToOne: false; referencedRelation: 'prescriptions'; referencedColumns: ['id'] },
          { foreignKeyName: 'mar_patient_id_fkey'; columns: ['patient_id']; isOneToOne: false; referencedRelation: 'patients'; referencedColumns: ['id'] },
        ];
      };
      encounter_attachments: {
        Row: { id: string; encounter_id: string; center_id: string; uploaded_by: string | null; storage_path: string; file_name: string; mime_type: string | null; size_bytes: number | null; kind: string; notes: string | null; created_at: string };
        Insert: { id?: string; encounter_id: string; center_id: string; uploaded_by?: string | null; storage_path: string; file_name: string; mime_type?: string | null; size_bytes?: number | null; kind?: string; notes?: string | null; created_at?: string };
        Update: Partial<Database['synchro']['Tables']['encounter_attachments']['Insert']>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      is_center_staff: { Args: { c_id: string }; Returns: boolean };
      has_role: { Args: { c_id: string; r: RoleKey }; Returns: boolean };
      current_staff_id: { Args: { c_id: string }; Returns: string | null };
    };
    Enums: {
      gender: Gender;
      blood_type: BloodType;
      appointment_status: AppointmentStatus;
      encounter_status: EncounterStatus;
      lab_status: LabStatus;
      imaging_modality: ImagingModality;
      imaging_status: ImagingStatus;
      prescription_status: PrescriptionStatus;
      invoice_status: InvoiceStatus;
      role_key: RoleKey;
      center_type: CenterType;
      administration_status: AdministrationStatus;
    };
    CompositeTypes: Record<string, never>;
  };
};

// Row aliases for ergonomic use in components.
export type Center = Database['synchro']['Tables']['centers']['Row'];
export type Staff = Database['synchro']['Tables']['staff']['Row'];
export type RoleAssignment = Database['synchro']['Tables']['role_assignments']['Row'];
export type Patient = Database['synchro']['Tables']['patients']['Row'];
export type Appointment = Database['synchro']['Tables']['appointments']['Row'];
export type Encounter = Database['synchro']['Tables']['encounters']['Row'];
export type Diagnosis = Database['synchro']['Tables']['diagnoses']['Row'];
export type Vital = Database['synchro']['Tables']['vitals']['Row'];
export type LabTest = Database['synchro']['Tables']['lab_tests']['Row'];
export type LabOrder = Database['synchro']['Tables']['lab_orders']['Row'];
export type ImagingStudy = Database['synchro']['Tables']['imaging_studies']['Row'];
export type ImagingFile = Database['synchro']['Tables']['imaging_files']['Row'];
export type ImagingAnnotation = Database['synchro']['Tables']['imaging_annotations']['Row'];
export type Medication = Database['synchro']['Tables']['medications']['Row'];
export type Prescription = Database['synchro']['Tables']['prescriptions']['Row'];
export type PharmacyInventoryItem = Database['synchro']['Tables']['pharmacy_inventory']['Row'];
export type PharmacyDispense = Database['synchro']['Tables']['pharmacy_dispenses']['Row'];
export type Invoice = Database['synchro']['Tables']['invoices']['Row'];
export type InvoiceItem = Database['synchro']['Tables']['invoice_items']['Row'];
export type Payment = Database['synchro']['Tables']['payments']['Row'];
export type AiDataset = Database['synchro']['Tables']['ai_datasets']['Row'];
export type AiDatasetItem = Database['synchro']['Tables']['ai_dataset_items']['Row'];
export type AiDatasetVersion = Database['synchro']['Tables']['ai_dataset_versions']['Row'];
export type AiDatasetVersionItem = Database['synchro']['Tables']['ai_dataset_version_items']['Row'];
export type PatientDateShift = Database['synchro']['Tables']['patient_date_shifts']['Row'];
export type AiConsentRevocation = Database['synchro']['Tables']['ai_consent_revocations']['Row'];

export type AiSourceType =
  | 'imaging_study'
  | 'vital_trajectory'
  | 'lab_trajectory'
  | 'diagnosis_sequence'
  | 'encounter'
  | 'immunization'
  | 'mar'
  | 'encounter_attachment';
export type SurveillanceSignal = Database['synchro']['Tables']['surveillance_signals']['Row'];
export type AuditEntry = Database['synchro']['Tables']['audit_log']['Row'];
export type Vaccine = Database['synchro']['Tables']['vaccines']['Row'];
export type VaccineLot = Database['synchro']['Tables']['vaccine_lots']['Row'];
export type Immunization = Database['synchro']['Tables']['immunizations']['Row'];
export type MedicationAdministration = Database['synchro']['Tables']['medication_administrations']['Row'];
export type EncounterAttachment = Database['synchro']['Tables']['encounter_attachments']['Row'];
