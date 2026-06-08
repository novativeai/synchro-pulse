/**
 * Source-type-specific de-identification extractors.
 * Each function takes a raw row + supporting context and returns an export-safe
 * record with pseudonyms, generalized demographics, and shifted dates.
 */
import { deidentifyImagingStudy, pseudonymize } from '@/lib/deidentify';
import { shiftDateOnly, shiftTimestamp } from '@/lib/deid-date-shift';
import { scrubPhi } from '@/lib/phi-scrub';
import type {
  Diagnosis,
  Encounter,
  EncounterAttachment,
  ImagingAnnotation,
  ImagingFile,
  ImagingStudy,
  Immunization,
  LabOrder,
  Medication,
  MedicationAdministration,
  Patient,
  Vaccine,
  Vital,
} from '@/lib/database.types';

interface PatientCtx {
  patient: Pick<Patient, 'id' | 'date_of_birth' | 'gender' | 'postal_code' | 'country' | 'first_name' | 'last_name'>;
  shiftDays: number;
}

function ageBandAt(dobIso: string | null, when: Date): { age_years: number | null; age_band: string } {
  if (!dobIso) return { age_years: null, age_band: 'unknown' };
  const dob = new Date(dobIso);
  if (isNaN(dob.getTime())) return { age_years: null, age_band: 'unknown' };
  let y = when.getFullYear() - dob.getFullYear();
  const m = when.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && when.getDate() < dob.getDate())) y--;
  if (y < 5) return { age_years: y, age_band: '0-4' };
  if (y < 18) return { age_years: y, age_band: '5-17' };
  if (y < 30) return { age_years: y, age_band: '18-29' };
  if (y < 45) return { age_years: y, age_band: '30-44' };
  if (y < 60) return { age_years: y, age_band: '45-59' };
  if (y < 75) return { age_years: y, age_band: '60-74' };
  if (y < 90) return { age_years: y, age_band: '75-89' };
  return { age_years: null, age_band: '90+' };
}

function geoPrefix(p: PatientCtx['patient']): string | null {
  return p.postal_code ? p.postal_code.replace(/\s+/g, '').slice(0, 3) : null;
}

// =====================================================================
// Imaging — re-use existing deidentifyImagingStudy
// =====================================================================
export function extractImagingStudy(
  study: ImagingStudy,
  ctx: PatientCtx,
  files: ImagingFile[],
  annotations: ImagingAnnotation[],
) {
  return deidentifyImagingStudy(study, ctx.patient, files, annotations);
}

// =====================================================================
// Vital trajectory — full longitudinal series for one patient
// =====================================================================
export function extractVitalTrajectory(ctx: PatientCtx, vitals: Vital[]) {
  return {
    patient_token: pseudonymize(ctx.patient.id),
    gender: ctx.patient.gender,
    geo_prefix: geoPrefix(ctx.patient),
    country: ctx.patient.country,
    points: vitals
      .filter((v) => v.recorded_at)
      .map((v) => {
        const recorded = new Date(v.recorded_at);
        const age = ageBandAt(ctx.patient.date_of_birth, recorded);
        return {
          recorded_at_shifted: shiftTimestamp(v.recorded_at, ctx.shiftDays),
          age_years_at: age.age_years,
          bp_systolic: v.bp_systolic,
          bp_diastolic: v.bp_diastolic,
          heart_rate: v.heart_rate,
          spo2: v.spo2,
          temperature: v.temperature,
          respiratory_rate: v.respiratory_rate,
          weight_kg: v.weight_kg,
          height_cm: v.height_cm,
          pain_score: v.pain_score,
        };
      })
      .sort((a, b) => (a.recorded_at_shifted ?? '').localeCompare(b.recorded_at_shifted ?? '')),
  };
}

// =====================================================================
// Lab trajectory — longitudinal lab values per test code
// =====================================================================
export function extractLabTrajectory(
  ctx: PatientCtx,
  orders: LabOrder[],
  testRefs: Map<string, { unit: string | null; ref_low: number | null; ref_high: number | null }>,
) {
  const byTest = new Map<string, LabOrder[]>();
  for (const o of orders) {
    if (o.status !== 'resulted' || !o.test_code) continue;
    const list = byTest.get(o.test_code) ?? [];
    list.push(o);
    byTest.set(o.test_code, list);
  }
  return {
    patient_token: pseudonymize(ctx.patient.id),
    gender: ctx.patient.gender,
    geo_prefix: geoPrefix(ctx.patient),
    country: ctx.patient.country,
    series: Array.from(byTest.entries()).map(([code, items]) => {
      const ref = testRefs.get(code);
      return {
        test_code: code,
        unit: ref?.unit ?? null,
        ref_low: ref?.ref_low ?? null,
        ref_high: ref?.ref_high ?? null,
        points: items
          .map((o) => {
            const when = o.resulted_at ?? o.ordered_at;
            const dt = new Date(when);
            return {
              resulted_at_shifted: shiftTimestamp(when, ctx.shiftDays),
              age_years_at: ageBandAt(ctx.patient.date_of_birth, dt).age_years,
              value: o.value,
              value_text: o.value_text,
              abnormal_flag: o.abnormal_flag,
            };
          })
          .sort((a, b) => (a.resulted_at_shifted ?? '').localeCompare(b.resulted_at_shifted ?? '')),
      };
    }),
  };
}

// =====================================================================
// Diagnosis sequence — ordered ICD-10 across all encounters
// =====================================================================
export function extractDiagnosisSequence(ctx: PatientCtx, diagnoses: Diagnosis[]) {
  return {
    patient_token: pseudonymize(ctx.patient.id),
    gender: ctx.patient.gender,
    geo_prefix: geoPrefix(ctx.patient),
    country: ctx.patient.country,
    sequence: diagnoses
      .map((d) => {
        const onset = d.onset_date ?? d.created_at;
        const dt = new Date(onset);
        return {
          icd10_code: d.icd10_code,
          description: d.description,
          is_primary: d.is_primary,
          onset_shifted: shiftDateOnly(onset, ctx.shiftDays),
          age_years_at: ageBandAt(ctx.patient.date_of_birth, dt).age_years,
        };
      })
      .sort((a, b) => (a.onset_shifted ?? '').localeCompare(b.onset_shifted ?? '')),
  };
}

// =====================================================================
// Encounter (with scrubbed SOAP text)
// =====================================================================
export function extractEncounter(ctx: PatientCtx, encounter: Encounter, providerNames: string[]) {
  const dt = new Date(encounter.encounter_date);
  const ageInfo = ageBandAt(ctx.patient.date_of_birth, dt);
  const scrubOpts = {
    patientNames: [ctx.patient.first_name, ctx.patient.last_name, `${ctx.patient.first_name} ${ctx.patient.last_name}`],
    providerNames,
  };
  return {
    encounter_token: pseudonymize(encounter.id),
    patient_token: pseudonymize(ctx.patient.id),
    encounter_date_shifted: shiftTimestamp(encounter.encounter_date, ctx.shiftDays),
    age_years_at: ageInfo.age_years,
    age_band: ageInfo.age_band,
    gender: ctx.patient.gender,
    status: encounter.status,
    chief_complaint: scrubPhi(encounter.chief_complaint, scrubOpts),
    subjective: scrubPhi(encounter.subjective, scrubOpts),
    objective: scrubPhi(encounter.objective, scrubOpts),
    assessment: scrubPhi(encounter.assessment, scrubOpts),
    plan: scrubPhi(encounter.plan, scrubOpts),
  };
}

// =====================================================================
// Immunization
// =====================================================================
export function extractImmunization(ctx: PatientCtx, imm: Immunization, vaccine: Vaccine | null) {
  const dt = new Date(imm.administered_at);
  return {
    patient_token: pseudonymize(ctx.patient.id),
    cvx_code: vaccine?.cvx_code ?? null,
    vaccine_name: vaccine?.short_name ?? vaccine?.name ?? null,
    vaccine_group: vaccine?.vaccine_group ?? null,
    dose_number: imm.dose_number,
    route: imm.route,
    site: imm.site,
    administered_at_shifted: shiftTimestamp(imm.administered_at, ctx.shiftDays),
    age_years_at: ageBandAt(ctx.patient.date_of_birth, dt).age_years,
    adverse_reaction: imm.adverse_reaction,
  };
}

// =====================================================================
// Medication administration
// =====================================================================
export function extractMar(
  ctx: PatientCtx,
  mar: MedicationAdministration,
  medication: Pick<Medication, 'name' | 'generic_name' | 'strength' | 'route' | 'category' | 'controlled'> | null,
) {
  const dt = new Date(mar.administered_at ?? mar.scheduled_at ?? new Date().toISOString());
  return {
    patient_token: pseudonymize(ctx.patient.id),
    medication_name: medication?.name ?? null,
    generic_name: medication?.generic_name ?? null,
    strength: medication?.strength ?? null,
    controlled: medication?.controlled ?? false,
    scheduled_at_shifted: shiftTimestamp(mar.scheduled_at, ctx.shiftDays),
    administered_at_shifted: shiftTimestamp(mar.administered_at, ctx.shiftDays),
    status: mar.status,
    dose_given: mar.dose_given,
    route: mar.route,
    age_years_at: ageBandAt(ctx.patient.date_of_birth, dt).age_years,
  };
}

// =====================================================================
// Encounter attachment (image kind: ECG, wound photo, etc.)
// =====================================================================
export function extractEncounterAttachment(ctx: PatientCtx, att: EncounterAttachment) {
  return {
    attachment_token: pseudonymize(att.id),
    encounter_token: pseudonymize(att.encounter_id),
    patient_token: pseudonymize(ctx.patient.id),
    kind: att.kind,
    mime_type: att.mime_type,
    size_bytes: att.size_bytes,
    uploaded_at_shifted: shiftTimestamp(att.created_at, ctx.shiftDays),
  };
}

// =====================================================================
// Deterministic train/val/test split assigned per item by hash.
// =====================================================================
export function deterministicSplit(seed: string, key: string, ratios = { train: 0.7, val: 0.15 }): 'train' | 'val' | 'test' {
  // Simple FNV-like hash of (seed || key) to a [0,1) value.
  let h = 2166136261;
  const s = `${seed}\x00${key}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const u = (h >>> 0) / 0xffffffff;
  if (u < ratios.train) return 'train';
  if (u < ratios.train + ratios.val) return 'val';
  return 'test';
}

// =====================================================================
// Frozen-version manifest. One membership row per dataset item.
// =====================================================================
export interface ManifestEntry {
  source_type: string;
  source_id: string;
  split: string;
}

/**
 * Canonical, order-independent serialization of a frozen version's membership.
 * Hashing this string with SHA-256 yields the immutable manifest hash. The split
 * seed is bound in, so two versions with identical members but a different seed
 * (hence different splits) produce different hashes.
 */
export function canonicalManifest(seed: string, entries: ManifestEntry[]): string {
  const lines = entries
    .map((e) => `${e.source_type}:${e.source_id}:${e.split}`)
    .sort();
  return `seed=${seed}\n${lines.join('\n')}`;
}
