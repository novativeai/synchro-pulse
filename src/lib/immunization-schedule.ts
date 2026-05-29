import type { Immunization, Vaccine } from '@/lib/database.types';

export interface DoseDueRow {
  vaccine: Vaccine;
  doses_given: number;
  doses_total: number;
  next_dose_number: number | null;
  status: 'up_to_date' | 'due' | 'overdue' | 'not_age_eligible' | 'complete';
}

function ageMonths(dob: string | null | undefined, now = new Date()): number | null {
  if (!dob) return null;
  const birth = new Date(dob);
  if (isNaN(birth.getTime())) return null;
  const months = (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth());
  return now.getDate() < birth.getDate() ? months - 1 : months;
}

/**
 * Compute vaccine-by-vaccine status for one patient given their dose history.
 * Honours `min_age_months` / `max_age_months` and `schedule_doses` from the
 * catalog so a clinic can see at a glance what's due today.
 */
export function computeDoseStatus(
  patientDob: string | null,
  vaccines: Vaccine[],
  history: Immunization[],
): DoseDueRow[] {
  const months = ageMonths(patientDob);
  const givenByVaccine = new Map<string, Immunization[]>();
  for (const i of history) {
    const list = givenByVaccine.get(i.vaccine_id) ?? [];
    list.push(i);
    givenByVaccine.set(i.vaccine_id, list);
  }

  return vaccines.map((v) => {
    const given = givenByVaccine.get(v.id) ?? [];
    const doses_given = given.length;
    const doses_total = v.schedule_doses;
    const next_dose_number = doses_given >= doses_total ? null : doses_given + 1;

    if (doses_given >= doses_total) {
      return { vaccine: v, doses_given, doses_total, next_dose_number: null, status: 'complete' as const };
    }
    if (months == null) {
      return { vaccine: v, doses_given, doses_total, next_dose_number, status: 'due' as const };
    }
    if (months < v.min_age_months) {
      return { vaccine: v, doses_given, doses_total, next_dose_number, status: 'not_age_eligible' as const };
    }
    if (v.max_age_months != null && months > v.max_age_months) {
      // Past the eligible age window; only flag overdue if no doses given.
      if (doses_given === 0) {
        return { vaccine: v, doses_given, doses_total, next_dose_number, status: 'overdue' as const };
      }
      return { vaccine: v, doses_given, doses_total, next_dose_number, status: 'up_to_date' as const };
    }
    // Eligible — overdue if patient is 30+ days past the min age and missing any doses.
    const overdueThresholdMonths = v.min_age_months + 1;
    if (months > overdueThresholdMonths && doses_given < doses_total) {
      return { vaccine: v, doses_given, doses_total, next_dose_number, status: 'overdue' as const };
    }
    return { vaccine: v, doses_given, doses_total, next_dose_number, status: 'due' as const };
  });
}
