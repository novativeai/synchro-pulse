import type { RoleKey } from '@/lib/database.types';

export type Permission =
  | 'patients.read'
  | 'patients.write'
  | 'patients.delete'
  | 'patients.export'
  | 'appointments.read'
  | 'appointments.write'
  | 'encounters.read'
  | 'encounters.write'
  | 'encounters.sign'
  | 'vitals.read'
  | 'vitals.write'
  | 'labs.read'
  | 'labs.order'
  | 'labs.result'
  | 'imaging.read'
  | 'imaging.order'
  | 'imaging.upload'
  | 'imaging.annotate'
  | 'imaging.assign'
  | 'prescriptions.read'
  | 'prescriptions.write'
  | 'mar.read'
  | 'mar.administer'
  | 'pharmacy.read'
  | 'pharmacy.dispense'
  | 'pharmacy.manage'
  | 'immunizations.read'
  | 'immunizations.administer'
  | 'immunizations.manage'
  | 'billing.read'
  | 'billing.write'
  | 'surveillance.read'
  | 'surveillance.export'
  | 'ai.read'
  | 'ai.curate'
  | 'staff.read'
  | 'staff.manage'
  | 'audit.read'
  | 'center.manage';

export const ROLE_PERMISSIONS: Record<RoleKey, Permission[]> = {
  admin: [
    'patients.read', 'patients.write', 'patients.delete', 'patients.export',
    'appointments.read', 'appointments.write',
    'encounters.read', 'encounters.write', 'encounters.sign',
    'vitals.read', 'vitals.write',
    'labs.read', 'labs.order', 'labs.result',
    'imaging.read', 'imaging.order', 'imaging.upload', 'imaging.annotate', 'imaging.assign',
    'prescriptions.read', 'prescriptions.write',
    'mar.read', 'mar.administer',
    'pharmacy.read', 'pharmacy.dispense', 'pharmacy.manage',
    'immunizations.read', 'immunizations.administer', 'immunizations.manage',
    'billing.read', 'billing.write',
    'surveillance.read', 'surveillance.export', 'ai.read', 'ai.curate',
    'staff.read', 'staff.manage',
    'audit.read', 'center.manage',
  ],
  doctor: [
    'patients.read', 'patients.write', 'patients.export',
    'appointments.read', 'appointments.write',
    'encounters.read', 'encounters.write', 'encounters.sign',
    'vitals.read', 'vitals.write',
    'labs.read', 'labs.order',
    'imaging.read', 'imaging.order', 'imaging.annotate', 'imaging.assign',
    'prescriptions.read', 'prescriptions.write',
    'mar.read', 'mar.administer',
    'immunizations.read', 'immunizations.administer',
    'surveillance.read', 'ai.read',
    'staff.read',
  ],
  nurse: [
    'patients.read', 'patients.write',
    'appointments.read', 'appointments.write',
    'encounters.read',
    'vitals.read', 'vitals.write',
    'labs.read', 'labs.order',
    'imaging.read',
    'prescriptions.read',
    'mar.read', 'mar.administer',
    'immunizations.read', 'immunizations.administer',
    'staff.read',
  ],
  lab_tech: [
    'patients.read',
    'labs.read', 'labs.result',
    'staff.read',
  ],
  pharmacist: [
    'patients.read',
    'prescriptions.read',
    'pharmacy.read', 'pharmacy.dispense', 'pharmacy.manage',
    'mar.read',
    'staff.read',
  ],
  receptionist: [
    'patients.read', 'patients.write',
    'appointments.read', 'appointments.write',
    'immunizations.read',
    'billing.read',
    'staff.read',
  ],
  billing: [
    'patients.read',
    'encounters.read',
    'billing.read', 'billing.write',
    'staff.read',
  ],
  researcher: [
    'surveillance.read', 'surveillance.export',
    'ai.read', 'ai.curate',
    'imaging.read', 'imaging.annotate',
    'patients.read',
  ],
  viewer: [
    'patients.read',
    'appointments.read',
    'encounters.read',
    'vitals.read',
    'labs.read',
    'imaging.read',
    'prescriptions.read',
    'mar.read',
    'immunizations.read',
    'staff.read',
  ],
};

export const ROLE_LABEL: Record<RoleKey, string> = {
  admin: 'Administrator',
  doctor: 'Physician',
  nurse: 'Nurse',
  lab_tech: 'Lab Technician',
  pharmacist: 'Pharmacist',
  receptionist: 'Receptionist',
  billing: 'Billing',
  researcher: 'Researcher',
  viewer: 'Viewer',
};

export const ROLE_DESC: Record<RoleKey, string> = {
  admin: 'Full control over the center, staff, billing, and AI consent settings.',
  doctor: 'Clinical care: encounters, prescriptions, lab/imaging orders.',
  nurse: 'Patient triage, vitals, intake, and care coordination.',
  lab_tech: 'Lab order management and result entry.',
  pharmacist: 'Prescription dispensing and pharmacy inventory.',
  receptionist: 'Scheduling, registration, basic patient demographics.',
  billing: 'Invoices, payments, insurance claim management.',
  researcher: 'AI dataset curation and surveillance read access.',
  viewer: 'Read-only access for audit and consultation.',
};

export function rolesToPermissions(roles: RoleKey[]): Set<Permission> {
  const set = new Set<Permission>();
  for (const r of roles) {
    for (const p of ROLE_PERMISSIONS[r] ?? []) set.add(p);
  }
  return set;
}

export function can(roles: RoleKey[], perm: Permission): boolean {
  for (const r of roles) {
    if ((ROLE_PERMISSIONS[r] ?? []).includes(perm)) return true;
  }
  return false;
}

export const ALL_ROLES: RoleKey[] = [
  'admin', 'doctor', 'nurse', 'lab_tech', 'pharmacist',
  'receptionist', 'billing', 'researcher', 'viewer',
];

export const ALL_PERMISSIONS: Permission[] = [
  'patients.read', 'patients.write', 'patients.delete', 'patients.export',
  'appointments.read', 'appointments.write',
  'encounters.read', 'encounters.write', 'encounters.sign',
  'vitals.read', 'vitals.write',
  'labs.read', 'labs.order', 'labs.result',
  'imaging.read', 'imaging.order', 'imaging.upload', 'imaging.annotate', 'imaging.assign',
  'prescriptions.read', 'prescriptions.write',
  'mar.read', 'mar.administer',
  'pharmacy.read', 'pharmacy.dispense', 'pharmacy.manage',
  'immunizations.read', 'immunizations.administer', 'immunizations.manage',
  'billing.read', 'billing.write',
  'surveillance.read', 'surveillance.export', 'ai.read', 'ai.curate',
  'staff.read', 'staff.manage',
  'audit.read', 'center.manage',
];
