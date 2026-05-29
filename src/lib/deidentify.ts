import { createHash, randomBytes } from 'node:crypto';

const SALT = process.env.DEID_SALT ?? '';
if (!SALT && process.env.NODE_ENV === 'production') {
  console.warn('[deidentify] DEID_SALT not set — using ephemeral fallback. Set DEID_SALT in production.');
}
const EFFECTIVE_SALT = SALT || randomBytes(32).toString('hex');

/**
 * One-way pseudonymization for identifiers — same input always produces the
 * same opaque token, so a study + patient correlation is preserved without
 * exposing the original ID. The salt makes it impossible to rainbow-attack.
 */
export function pseudonymize(id: string): string {
  const h = createHash('sha256');
  h.update(EFFECTIVE_SALT);
  h.update('\x00');
  h.update(id);
  return h.digest('hex').slice(0, 24);
}

/** Strip ages above 89 per HIPAA Safe Harbor §164.514(b)(2)(i)(C). */
function generalizeAge(years: number | null): { age_years: number | null; age_band: string } {
  if (years == null || isNaN(years)) return { age_years: null, age_band: 'unknown' };
  if (years < 5) return { age_years: years, age_band: '0-4' };
  if (years < 18) return { age_years: years, age_band: '5-17' };
  if (years < 30) return { age_years: years, age_band: '18-29' };
  if (years < 45) return { age_years: years, age_band: '30-44' };
  if (years < 60) return { age_years: years, age_band: '45-59' };
  if (years < 75) return { age_years: years, age_band: '60-74' };
  if (years < 90) return { age_years: years, age_band: '75-89' };
  return { age_years: null, age_band: '90+' };
}

function ageFromDob(dob: string | null): number | null {
  if (!dob) return null;
  const birth = new Date(dob);
  if (isNaN(birth.getTime())) return null;
  const now = new Date();
  let y = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) y--;
  return y;
}

export interface DeidentifiedImagingStudy {
  // No raw IDs leak — these are stable pseudonyms.
  study_token: string;
  patient_token: string;
  center_token: string;
  modality: string;
  body_part: string | null;
  indication: string | null;
  status: string;
  acquired_year: number | null;
  ai_findings: unknown | null;
  ai_confidence: number | null;
  ai_model_version: string | null;
  // Demographics, generalized per HIPAA Safe Harbor.
  age_years: number | null;
  age_band: string;
  gender: string;
  // Geography limited to first 3 chars of postal code (Safe Harbor §164.514(b)(2)(i)(B)).
  geo_prefix: string | null;
  country: string | null;
  // Annotations carry the label payload that's the real training signal.
  annotations: Array<{ label: string; confidence: number; bbox: unknown | null }>;
  // Files — opaque tokens (referenced for export pipeline); URLs are generated separately.
  files: Array<{ file_token: string; mime_type: string | null; size_bytes: number | null; is_primary: boolean }>;
}

interface RawStudyForDeid {
  id: string;
  center_id: string;
  patient_id: string;
  modality: string;
  body_part: string | null;
  indication: string | null;
  status: string;
  acquired_at: string | null;
  ai_findings: unknown | null;
  ai_confidence: number | null;
  ai_model_version: string | null;
  consented_for_training: boolean;
}

interface RawPatientForDeid {
  date_of_birth: string | null;
  gender: string;
  postal_code: string | null;
  country: string | null;
}

interface RawFileForDeid {
  id: string;
  mime_type: string | null;
  size_bytes: number | null;
  is_primary: boolean;
}

interface RawAnnotationForDeid {
  label: string;
  confidence: number;
  bbox: unknown | null;
}

export function deidentifyImagingStudy(
  study: RawStudyForDeid,
  patient: RawPatientForDeid,
  files: RawFileForDeid[],
  annotations: RawAnnotationForDeid[],
): DeidentifiedImagingStudy | null {
  if (!study.consented_for_training) return null;
  const years = ageFromDob(patient.date_of_birth);
  const ageInfo = generalizeAge(years);
  const geoPrefix = patient.postal_code ? patient.postal_code.replace(/\s+/g, '').slice(0, 3) : null;
  const acquiredYear = study.acquired_at ? new Date(study.acquired_at).getUTCFullYear() : null;
  return {
    study_token: pseudonymize(study.id),
    patient_token: pseudonymize(study.patient_id),
    center_token: pseudonymize(study.center_id),
    modality: study.modality,
    body_part: study.body_part,
    indication: study.indication,
    status: study.status,
    acquired_year: acquiredYear,
    ai_findings: study.ai_findings,
    ai_confidence: study.ai_confidence,
    ai_model_version: study.ai_model_version,
    age_years: ageInfo.age_years,
    age_band: ageInfo.age_band,
    gender: patient.gender,
    geo_prefix: geoPrefix,
    country: patient.country,
    annotations: annotations.map((a) => ({ label: a.label, confidence: a.confidence, bbox: a.bbox })),
    files: files.map((f) => ({
      file_token: pseudonymize(f.id),
      mime_type: f.mime_type,
      size_bytes: f.size_bytes,
      is_primary: f.is_primary,
    })),
  };
}
