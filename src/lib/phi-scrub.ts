/**
 * Regex-based PHI scrubber for free-text clinical notes.
 * Coverage:
 *  - phone numbers (US + international common forms)
 *  - email addresses
 *  - SSN
 *  - MRN (our SP-XXXXXXXX format + generic record-number patterns)
 *  - dates (multiple formats) → <DATE>
 *  - explicit names passed in (patient first/last, doctor names)
 *
 * NOT a substitute for production-grade NER (Presidio, MedSpaCy). For shipping
 * exports we should pipe SOAP through a model. This regex pass is the
 * minimum defensive layer + the place to attach NER later.
 */

interface ScrubOptions {
  /** Patient's first and last name — replaced with <PATIENT_NAME>. */
  patientNames?: string[];
  /** Provider names from the encounter — replaced with <PROVIDER_NAME>. */
  providerNames?: string[];
}

const PHONE_RE = /\b(?:\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b/g;
const EMAIL_RE = /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g;
const SSN_RE = /\b\d{3}-\d{2}-\d{4}\b/g;
const MRN_RE = /\bSP-\d{8}\b/g;
const GENERIC_ID_RE = /\b(?:MRN|MR|record\s*(?:#|no\.?))\s*[:#]?\s*[A-Z0-9-]{4,}\b/gi;
const DATE_RE = /\b(?:\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:,?\s*\d{2,4})?)\b/gi;
const AGE_OVER_90_RE = /\b(?:9[0-9]|1[0-9]{2})\s*(?:y(?:ear|r)s?[-\s]?old|yo|y\/o)\b/gi;
const STREET_RE = /\b\d+\s+[A-Z][a-zA-Z]+\s+(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Ln|Lane|Dr|Drive|Way|Ct|Court|Pl|Place)\b/g;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function scrubPhi(text: string | null | undefined, opts: ScrubOptions = {}): string | null {
  if (!text) return null;
  let out = text;

  // Names first — order matters because phone numbers can contain digits adjacent to names.
  const names = [...(opts.patientNames ?? []), ...(opts.providerNames ?? [])]
    .map((n) => n.trim())
    .filter((n) => n.length >= 2)
    .sort((a, b) => b.length - a.length);
  for (const name of names) {
    const r = new RegExp(`\\b${escapeRegex(name)}\\b`, 'gi');
    out = out.replace(r, opts.patientNames?.includes(name) ? '<PATIENT_NAME>' : '<PROVIDER_NAME>');
  }

  out = out.replace(SSN_RE, '<SSN>');
  out = out.replace(MRN_RE, '<MRN>');
  out = out.replace(GENERIC_ID_RE, '<ID>');
  out = out.replace(EMAIL_RE, '<EMAIL>');
  out = out.replace(PHONE_RE, '<PHONE>');
  out = out.replace(STREET_RE, '<ADDRESS>');
  out = out.replace(DATE_RE, '<DATE>');
  out = out.replace(AGE_OVER_90_RE, '<AGE>');

  return out;
}

/** Quick stats so the curator UI can show "X PHI tokens removed". */
export function countPhiTokens(text: string | null | undefined, opts: ScrubOptions = {}): number {
  if (!text) return 0;
  const scrubbed = scrubPhi(text, opts);
  if (!scrubbed) return 0;
  return (scrubbed.match(/<(?:PATIENT_NAME|PROVIDER_NAME|SSN|MRN|ID|EMAIL|PHONE|ADDRESS|DATE|AGE)>/g) ?? []).length;
}
