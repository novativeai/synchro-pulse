'use client';

import { useEffect, useRef, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { EncounterAttachment } from '@/lib/database.types';
import { authHeaders, getSupabase } from '@/lib/supabase/client';
import { fmtDateTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

const KIND_OPTIONS = ['ecg', 'wound_photo', 'document', 'scan', 'consent_form', 'other'] as const;

export function EncounterAttachments({ encounterId, centerId }: { encounterId: string; centerId: string }) {
  const { active } = useAuth();
  const { push } = useToast();
  const [items, setItems] = useState<EncounterAttachment[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<EncounterAttachment | null>(null);
  const [uploading, setUploading] = useState(false);
  const [pickedKind, setPickedKind] = useState<(typeof KIND_OPTIONS)[number]>('ecg');
  const fileInput = useRef<HTMLInputElement>(null);

  const reload = async () => {
    const supabase = getSupabase();
    const { data } = await supabase
      .from('encounter_attachments')
      .select('*')
      .eq('encounter_id', encounterId)
      .order('created_at', { ascending: false });
    setItems(data ?? []);
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [encounterId]);

  const upload = async (file: File) => {
    setUploading(true);
    const presign = await fetch('/api/encounters/attachment-upload-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({
        encounterId,
        fileName: file.name,
        contentType: file.type || 'application/octet-stream',
        contentLength: file.size,
        kind: pickedKind,
      }),
    });
    if (!presign.ok) {
      const err = await presign.json();
      push(`Upload failed: ${err.error}`, { variant: 'danger' });
      setUploading(false);
      return;
    }
    const { url, key } = await presign.json();
    const put = await fetch(url, {
      method: 'PUT',
      body: file,
      headers: { 'Content-Type': file.type || 'application/octet-stream' },
    });
    if (!put.ok) {
      push('Upload failed', { variant: 'danger' });
      setUploading(false);
      return;
    }
    const supabase = getSupabase();
    const { data, error } = await supabase
      .from('encounter_attachments')
      .insert({
        encounter_id: encounterId,
        center_id: centerId,
        uploaded_by: active?.staff.id ?? null,
        storage_path: key,
        file_name: file.name,
        mime_type: file.type || null,
        size_bytes: file.size,
        kind: pickedKind,
      })
      .select()
      .single();
    setUploading(false);
    if (error || !data) {
      push(`Save failed: ${error?.message}`, { variant: 'danger' });
      return;
    }
    setItems((s) => [data, ...s]);
    audit({ action: 'upload', entity: 'encounter_attachment', entityId: data.id, metadata: { encounter_id: encounterId, kind: pickedKind } });
    push('Attachment uploaded');
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) await upload(f);
    e.target.value = '';
  };

  const openPreview = async (it: EncounterAttachment) => {
    setPreviewItem(it);
    setPreviewUrl(null);
    const res = await fetch('/api/encounters/attachment-view-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({ attachmentId: it.id }),
    });
    if (res.ok) {
      const { url } = await res.json();
      setPreviewUrl(url);
    }
  };

  const remove = async (it: EncounterAttachment) => {
    const supabase = getSupabase();
    await supabase.from('encounter_attachments').delete().eq('id', it.id);
    setItems((s) => s.filter((x) => x.id !== it.id));
    audit({ action: 'delete', entity: 'encounter_attachment', entityId: it.id });
    if (previewItem?.id === it.id) {
      setPreviewItem(null);
      setPreviewUrl(null);
    }
  };

  const isImage = (m: string | null) => Boolean(m && m.startsWith('image/'));

  return (
    <div className="card">
      <div className="card-h">
        <h3><I.Folder size={14} /> Attachments · {items.length}</h3>
        <div className="flex-row gap-8">
          <select value={pickedKind} onChange={(e) => setPickedKind(e.target.value as (typeof KIND_OPTIONS)[number])} style={{ height: 32, border: '1px solid var(--line-2)', borderRadius: 8, padding: '0 8px' }}>
            {KIND_OPTIONS.map((k) => <option key={k} value={k}>{k.replace('_', ' ')}</option>)}
          </select>
          <input ref={fileInput} type="file" hidden onChange={onFile} accept="image/*,application/pdf" />
          <button className="btn btn-outline btn-sm" disabled={uploading} onClick={() => fileInput.current?.click()}>
            <I.Upload size={13} /> {uploading ? 'Uploading…' : 'Upload'}
          </button>
        </div>
      </div>

      <div className="card-b">
        {items.length === 0 && <div className="muted text-sm">No attachments yet. ECGs, wound photos, scanned consent forms — all live here.</div>}
        {items.length > 0 && (
          <div className="grid-2">
            <div className="flex-col gap-8">
              {items.map((it) => (
                <button
                  key={it.id}
                  onClick={() => openPreview(it)}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: 10,
                    border: '1px solid var(--line)',
                    borderRadius: 8,
                    textAlign: 'left',
                    background: previewItem?.id === it.id ? 'var(--accent-soft)' : 'var(--surface)',
                    cursor: 'pointer',
                  }}
                >
                  <div>
                    <Pill variant="ordered">{it.kind}</Pill>
                    <div style={{ fontSize: 13, fontWeight: 500, marginTop: 4 }}>{it.file_name}</div>
                    <div className="muted text-sm">
                      {it.mime_type ?? 'unknown'} · {it.size_bytes ? (it.size_bytes / 1024).toFixed(0) + 'kB' : '—'} · {fmtDateTime(it.created_at)}
                    </div>
                  </div>
                  <button
                    className="icon-btn"
                    onClick={(e) => { e.stopPropagation(); remove(it); }}
                    data-tip="Remove"
                  >
                    <I.Trash size={13} />
                  </button>
                </button>
              ))}
            </div>
            <div className="img-viewer" style={{ minHeight: 280 }}>
              {!previewItem && <div className="muted">Select an attachment</div>}
              {previewItem && !previewUrl && <div className="muted">Loading…</div>}
              {previewItem && previewUrl && (
                isImage(previewItem.mime_type)
                  ? <img src={previewUrl} alt={previewItem.file_name} />
                  : <a className="btn btn-accent" href={previewUrl} target="_blank" rel="noreferrer"><I.External size={13} /> Open in new tab</a>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
