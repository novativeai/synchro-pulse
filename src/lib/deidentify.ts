export function stableHash(value: string): string {
  const salt = process.env.DEID_SALT ?? 'dev-salt';
  const input = `${salt}:${value}`;
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function ageBand(dateOfBirth: string | null | undefined): string {
  if (!dateOfBirth) return 'unknown';
  const birth = new Date(dateOfBirth);
  if (Number.isNaN(birth.getTime())) return 'unknown';
  const age = new Date().getFullYear() - birth.getFullYear();
  if (age < 18) return '0-17';
  if (age < 35) return '18-34';
  if (age < 50) return '35-49';
  if (age < 65) return '50-64';
  return '65+';
}

export function truncatePostalCode(postalCode: string | null | undefined): string | null {
  if (!postalCode) return null;
  return postalCode.trim().slice(0, 3).toUpperCase();
}

export function scrubFreeText(text: string | null | undefined): string | null {
  if (!text) return null;
  return text
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED-SSN]')
    .replace(/\b\d{4}\s?\d{4}\s?\d{4}\s?\d{4}\b/g, '[REDACTED-CARD]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED-EMAIL]')
    .replace(/\b(?:\+?\d[\d\s-]{7,}\d)\b/g, '[REDACTED-PHONE]')
    .trim();
}

export function pseudonymize(value: string | null | undefined): string | null {
  if (!value) return null;
  return stableHash(value);
}

export function deidentifyImagingStudy(
  study: Record<string, unknown>,
  patient: Record<string, unknown>,
  files: Array<Record<string, unknown>>,
  annotations: Array<Record<string, unknown>>,
) {
  return {
    ...study,
    patient_token: pseudonymize(String(patient.id ?? '')),
    study_uid_token: study.study_uid ? stableHash(String(study.study_uid)) : null,
    accession_token: study.accession_number ? stableHash(String(study.accession_number)) : null,
    files: files.map((file) => ({
      ...file,
      file_token: pseudonymize(String(file.id ?? '')),
      path: file.path ? scrubFreeText(String(file.path)) : null,
    })),
    annotations: annotations.map((annotation) => ({
      ...annotation,
      text: annotation.text ? scrubFreeText(String(annotation.text)) : null,
    })),
  };
}
