'use client';

import { useEffect, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { CenterType } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { useAuth } from '@/store/auth';

const CENTER_TYPES: { value: CenterType; label: string }[] = [
  { value: 'hospital', label: 'Hospital' },
  { value: 'clinic', label: 'Clinic' },
  { value: 'lab', label: 'Laboratory' },
  { value: 'imaging_center', label: 'Imaging Center' },
  { value: 'pharmacy', label: 'Pharmacy' },
];

export default function SettingsPage() {
  const { active, can, refresh } = useAuth();
  const { push } = useToast();
  const [tab, setTab] = useState<'center' | 'ai' | 'integrations'>('center');
  const [name, setName] = useState('');
  const [type, setType] = useState<CenterType>('clinic');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [aiDefault, setAiDefault] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (active) {
      setName(active.center.name);
      setType(active.center.type);
      setCity(active.center.city ?? '');
      setCountry(active.center.country ?? '');
      setPhone(active.center.phone ?? '');
      setEmail(active.center.email ?? '');
      setAiDefault(active.center.ai_consent_default);
    }
  }, [active]);

  if (!active) return null;

  const save = async () => {
    setSaving(true);
    const supabase = getSupabase();
    await supabase
      .from('centers')
      .update({
        name: name.trim(),
        type,
        city: city.trim() || null,
        country: country.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        ai_consent_default: aiDefault,
        updated_at: new Date().toISOString(),
      })
      .eq('id', active.center.id);
    setSaving(false);
    audit({ action: 'update', entity: 'center', entityId: active.center.id });
    push('Settings saved');
    refresh();
  };

  const isAdmin = can('center.manage');

  return (
    <div className="page" style={{ maxWidth: 1100 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings</h1>
          <div className="page-sub">{active.center.name}</div>
        </div>
      </div>

      <div className="tabs mt-16">
        <button className={`tab ${tab === 'center' ? 'active' : ''}`} onClick={() => setTab('center')}>Center</button>
        <button className={`tab ${tab === 'ai' ? 'active' : ''}`} onClick={() => setTab('ai')}>AI ecosystem</button>
        <button className={`tab ${tab === 'integrations' ? 'active' : ''}`} onClick={() => setTab('integrations')}>Integrations</button>
      </div>

      {tab === 'center' && (
        <div className="card mt-16">
          <div className="card-h"><h3>Center profile</h3></div>
          <div className="card-b">
            <div className="row2">
              <div className="field">
                <label>Name</label>
                <input value={name} onChange={(e) => setName(e.target.value)} disabled={!isAdmin} />
              </div>
              <div className="field">
                <label>Type</label>
                <select value={type} onChange={(e) => setType(e.target.value as CenterType)} disabled={!isAdmin}>
                  {CENTER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
              </div>
            </div>
            <div className="row2 mt-12">
              <div className="field">
                <label>City</label>
                <input value={city} onChange={(e) => setCity(e.target.value)} disabled={!isAdmin} />
              </div>
              <div className="field">
                <label>Country</label>
                <input value={country} onChange={(e) => setCountry(e.target.value)} disabled={!isAdmin} />
              </div>
            </div>
            <div className="row2 mt-12">
              <div className="field">
                <label>Phone</label>
                <input value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!isAdmin} />
              </div>
              <div className="field">
                <label>Email</label>
                <input value={email} onChange={(e) => setEmail(e.target.value)} disabled={!isAdmin} />
              </div>
            </div>
            {isAdmin && (
              <div className="mt-16">
                <button className="btn btn-accent" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'ai' && (
        <div className="card mt-16">
          <div className="card-h"><h3>AI ecosystem participation</h3></div>
          <div className="card-b">
            <label className="flex-row gap-12" style={{ alignItems: 'flex-start', cursor: isAdmin ? 'pointer' : 'not-allowed' }}>
              <input type="checkbox" checked={aiDefault} onChange={(e) => setAiDefault(e.target.checked)} disabled={!isAdmin} />
              <div>
                <div style={{ fontWeight: 500 }}>Default new patients to AI training consent</div>
                <div className="muted text-sm" style={{ lineHeight: 1.5 }}>
                  When enabled, the consent checkbox on new patient creation is pre-checked.
                  Individual patients can always opt out. Consent is required before data
                  enters the federated training pool.
                </div>
              </div>
            </label>
            {isAdmin && (
              <div className="mt-16">
                <button className="btn btn-accent" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
              </div>
            )}
            <div className="ai-panel mt-24">
              <h4><I.Brain size={14} /> What gets shared</h4>
              <ul>
                <li><b>Imaging</b> with explicit consent + annotations (no PHI)</li>
                <li><b>Epidemic signals</b> — ICD-10 codes + region + age band only</li>
                <li><b>Lab patterns</b> (in roadmap) — abnormal-result aggregates</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {tab === 'integrations' && (
        <div className="card mt-16">
          <div className="card-h"><h3>Integrations</h3></div>
          <div className="card-b">
            <div className="grid-2">
              <IntegrationCard
                name="Cloudflare R2"
                status="connected"
                description="Imaging files are stored in your R2 bucket; presigned URLs gate every read."
              />
              <IntegrationCard
                name="Supabase"
                status="connected"
                description={`Database, auth, and RLS isolation. Project: ${process.env.NEXT_PUBLIC_SUPABASE_URL?.replace('https://', '').split('.')[0]}`}
              />
              <IntegrationCard
                name="HL7 / FHIR"
                status="planned"
                description="Inbound FHIR ingestion for labs and prior records."
              />
              <IntegrationCard
                name="DICOM gateway"
                status="planned"
                description="PACS-side gateway for direct DICOM ingestion into Imaging Studies."
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function IntegrationCard({ name, status, description }: { name: string; status: 'connected' | 'planned'; description: string }) {
  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 14 }}>
      <div className="flex-row justify-between">
        <div style={{ fontWeight: 600 }}>{name}</div>
        <Pill variant={status === 'connected' ? 'completed' : 'draft'}>{status}</Pill>
      </div>
      <div className="muted text-sm mt-8" style={{ lineHeight: 1.5 }}>{description}</div>
    </div>
  );
}
