'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { BloodType, Gender, Patient } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { fmtAge, fmtDate, generateMRN, initials as makeInitials } from '@/lib/utils';
import { useAuth } from '@/store/auth';

const GENDERS: Gender[] = ['male', 'female', 'other', 'unknown'];
const BLOOD: BloodType[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown'];

export default function PatientsPage() {
  return (
    <Suspense fallback={<div className="page"><div className="muted">Loading…</div></div>}>
      <PatientsInner />
    </Suspense>
  );
}

function PatientsInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const load = useMemo(() => async () => {
    if (!active) return;
    const supabase = getSupabase();
    setLoading(true);
    const { data } = await supabase
      .from('patients')
      .select('*')
      .eq('center_id', active.center.id)
      .order('updated_at', { ascending: false })
      .limit(500);
    setPatients(data ?? []);
    setLoading(false);
  }, [active]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (params?.get('new')) setCreateOpen(true);
  }, [params]);

  const filtered = patients.filter((p) => {
    if (!q.trim()) return true;
    const t = q.toLowerCase();
    return (
      `${p.first_name} ${p.last_name}`.toLowerCase().includes(t) ||
      p.mrn.toLowerCase().includes(t) ||
      (p.email ?? '').toLowerCase().includes(t) ||
      (p.phone ?? '').toLowerCase().includes(t)
    );
  });

  if (!active) return null;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Patients</h1>
          <div className="page-sub">{patients.length} total · multi-tenant by center</div>
        </div>
        {can('patients.write') && (
          <button className="btn btn-accent" onClick={() => setCreateOpen(true)}>
            <I.Plus size={14} /> New patient
          </button>
        )}
      </div>

      <div className="flex-row gap-8 mt-16 mb-16">
        <div className="search-bar" style={{ maxWidth: 360 }}>
          <I.Search size={14} />
          <input placeholder="Search name, MRN, email…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <span className="kicker">{filtered.length} shown</span>
      </div>

      <div className="table-wrap">
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr>
                <th>Patient</th>
                <th>MRN</th>
                <th>Age</th>
                <th>Sex</th>
                <th>Blood</th>
                <th>Phone</th>
                <th>AI consent</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={8} className="muted" style={{ textAlign: 'center', padding: 24 }}>Loading…</td></tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr className="empty-row"><td colSpan={8}>No patients match your search.</td></tr>
              )}
              {filtered.map((p) => (
                <tr key={p.id} onClick={() => router.push(`/patients/${p.id}`)} style={{ cursor: 'pointer' }}>
                  <td>
                    <div className="name-cell">
                      <span className="avatar" style={{ background: 'var(--accent)' }}>
                        {p.initials ?? makeInitials(`${p.first_name} ${p.last_name}`)}
                      </span>
                      <a className="row-link">{p.first_name} {p.last_name}</a>
                    </div>
                  </td>
                  <td className="mono muted">{p.mrn}</td>
                  <td>{fmtAge(p.date_of_birth)}</td>
                  <td className="muted">{p.gender}</td>
                  <td className="muted">{p.blood_type}</td>
                  <td className="muted">{p.phone ?? '—'}</td>
                  <td>{p.ai_consent ? <Pill variant="completed">Granted</Pill> : <Pill variant="cancelled">Withheld</Pill>}</td>
                  <td className="muted">{fmtDate(p.updated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <CreatePatientModal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          if (params?.get('new')) router.replace('/patients');
        }}
        onCreated={(p) => {
          push(`Created ${p.first_name} ${p.last_name}`);
          setCreateOpen(false);
          load();
          router.push(`/patients/${p.id}`);
        }}
      />
    </div>
  );
}

function CreatePatientModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (p: Patient) => void;
}) {
  const { active } = useAuth();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [mrn, setMrn] = useState(generateMRN());
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState<Gender>('unknown');
  const [bloodType, setBloodType] = useState<BloodType>('unknown');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [aiConsent, setAiConsent] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setFirstName('');
      setLastName('');
      setMrn(generateMRN());
      setDob('');
      setGender('unknown');
      setBloodType('unknown');
      setEmail('');
      setPhone('');
      setAiConsent(active?.center.ai_consent_default ?? true);
      setErr(null);
    }
  }, [open, active]);

  const submit = async () => {
    if (!active) return;
    setBusy(true);
    setErr(null);
    const supabase = getSupabase();
    const fullName = `${firstName} ${lastName}`.trim();
    const { data, error } = await supabase
      .from('patients')
      .insert({
        center_id: active.center.id,
        mrn: mrn.trim(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        initials: makeInitials(fullName),
        date_of_birth: dob || null,
        gender,
        blood_type: bloodType,
        email: email.trim() || null,
        phone: phone.trim() || null,
        ai_consent: aiConsent,
      })
      .select()
      .single();
    setBusy(false);
    if (error || !data) {
      setErr(error?.message ?? 'Could not create patient.');
      return;
    }
    audit({ action: 'create', entity: 'patient', entityId: data.id, metadata: { mrn: data.mrn } });
    onCreated(data);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New patient"
      size="lg"
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button
            className="btn btn-accent"
            onClick={submit}
            disabled={busy || !firstName.trim() || !lastName.trim() || !mrn.trim()}
          >
            {busy ? 'Creating…' : 'Create patient'}
          </button>
        </>
      }
    >
      <div className="row2">
        <div className="field">
          <label>First name *</label>
          <input value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
        </div>
        <div className="field">
          <label>Last name *</label>
          <input value={lastName} onChange={(e) => setLastName(e.target.value)} required />
        </div>
      </div>
      <div className="row2">
        <div className="field">
          <label>Medical record number *</label>
          <input className="mono" value={mrn} onChange={(e) => setMrn(e.target.value)} required />
        </div>
        <div className="field">
          <label>Date of birth</label>
          <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} />
        </div>
      </div>
      <div className="row2">
        <div className="field">
          <label>Sex</label>
          <select value={gender} onChange={(e) => setGender(e.target.value as Gender)}>
            {GENDERS.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
        <div className="field">
          <label>Blood type</label>
          <select value={bloodType} onChange={(e) => setBloodType(e.target.value as BloodType)}>
            {BLOOD.map((b) => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
      </div>
      <div className="row2">
        <div className="field">
          <label>Email</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label>Phone</label>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
      </div>
      <div className="field">
        <label className="flex-row gap-8" style={{ cursor: 'pointer' }}>
          <input type="checkbox" checked={aiConsent} onChange={(e) => setAiConsent(e.target.checked)} />
          <span>Patient consents to anonymized data being used for AI model training</span>
        </label>
        <span className="hint">Used by the AI Data Lake. Patients can opt out at any time.</span>
      </div>
      {err && <div className="err" style={{ color: 'var(--danger)' }}>{err}</div>}
    </Modal>
  );
}
