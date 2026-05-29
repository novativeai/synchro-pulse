import { createHash } from 'node:crypto';

const SALT = process.env.DEID_SALT ?? '';

/**
 * Deterministically derive a per-patient day offset (in days) for date shifting.
 * The same patient always produces the same shift; the shift is independent of
 * any other patient. Range: ±365 days. Salted so two centers can't collide.
 */
export function deriveDateShiftDays(patientId: string): number {
  const h = createHash('sha256');
  h.update(SALT);
  h.update('\x00');
  h.update(patientId);
  const hex = h.digest('hex');
  // Interpret first 4 bytes as a uint32, modulo 730 (so we cover ~2yr range), centred on 0.
  const n = parseInt(hex.slice(0, 8), 16);
  return (n % 731) - 365;
}

/** Apply a day offset to an ISO date string; returns YYYY-MM-DD (year drift preserved). */
export function shiftDateOnly(iso: string | null | undefined, days: number): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Apply a day offset to a timestamp; preserves time-of-day. */
export function shiftTimestamp(iso: string | null | undefined, days: number): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}
