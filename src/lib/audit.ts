import type { Json } from '@/lib/database.types';
import { authHeaders } from '@/lib/supabase/client';

export type AuditAction =
  | 'create' | 'read' | 'update' | 'delete' | 'export'
  | 'sign' | 'dispense' | 'upload' | 'annotate' | 'invite'
  | 'role_change' | 'sign_in' | 'sign_out';

export type AuditEntity =
  | 'patient' | 'appointment' | 'encounter' | 'diagnosis' | 'vital'
  | 'lab_order' | 'imaging_study' | 'imaging_file' | 'imaging_annotation'
  | 'encounter_attachment'
  | 'prescription' | 'pharmacy_dispense' | 'pharmacy_inventory'
  | 'medication_administration' | 'immunization' | 'vaccine_lot'
  | 'invoice' | 'payment' | 'staff' | 'role_assignment'
  | 'ai_dataset' | 'ai_dataset_item' | 'surveillance' | 'center' | 'auth';

interface AuditInput {
  action: AuditAction;
  entity: AuditEntity;
  entityId?: string | null;
  metadata?: Json | null;
}

/**
 * Fire-and-forget audit logger. Never blocks the user; any failures
 * surface as console errors only.
 */
export function audit({ action, entity, entityId = null, metadata = null }: AuditInput): void {
  if (typeof window === 'undefined') return;
  void (async () => {
    const auth = await authHeaders();
    await fetch('/api/audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth },
      keepalive: true,
      body: JSON.stringify({ action, entity, entity_id: entityId, metadata }),
    });
  })().catch((err: unknown) => {
    console.warn('[audit] dispatch failed', err);
  });
}
