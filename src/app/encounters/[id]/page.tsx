'use client';

import { useRouter } from 'next/navigation';
import { use, useEffect, useState } from 'react';
import { I } from '@/components/ui/icons';
import { Modal } from '@/components/ui/modal';
import { Pill } from '@/components/ui/pill';
import { useToast } from '@/components/ui/toast';
import { EncounterAttachments } from '@/components/encounters/attachments';
import { audit } from '@/lib/audit';
import type { Diagnosis, Encounter, Patient } from '@/lib/database.types';
import { ICD10_COMMON } from '@/lib/icd10';
import { getSupabase } from '@/lib/supabase/client';
import { fmtDateTime } from '@/lib/utils';
import { useAuth } from '@/store/auth';

export default function EncounterDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { active, can } = useAuth();
  const { push } = useToast();
  const [encounter, setEncounter] = useState<Encounter | null>(null);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [diagnoses, setDiagnoses] = useState<Diagnosis[]>([]);
  const [s, setS] = useState('');
  const [o, setO] = useState('');
  const [aField, setAField] = useState('');
  const [pField, setPField] = useState('');
  const [chief, setChief] = useState('');
  const [saving, setSaving] = useState(false);
  const [dxOpen, setDxOpen] = useState(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    (async () => {
      const supabase = getSupabase();
      const { data: e } = await supabase.from('encounters').select('*').eq('id', id).maybeSingle();
      if (cancelled) return;
      setEncounter(e ?? null);
      setChief(e?.chief_complaint ?? '');
      setS(e?.subjective ?? '');
      setO(e?.objective ?? '');
      setAField(e?.assessment ?? '');
      setPField(e?.plan ?? '');
      if (e?.patient_id) {
        const [{ data: p }, { data: dx }] = await Promise.all([
          supabase.from('patients').select('*').eq('id', e.patient_id).maybeSingle(),
          supabase.from('diagnoses').select('*').eq('encounter_id', id).order('created_at', { ascending: false }),
        ]);
        if (cancelled) return;
        setPatient(p ?? null);
        setDiagnoses(dx ?? []);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, active]);

  const save = async () => {
    if (!encounter) return;
    setSaving(true);
    const supabase = getSupabase();
    await supabase
      .from('encounters')
      .update({
        chief_complaint: chief.trim() || null,
        subjective: s.trim() || null,
        objective: o.trim() || null,
        assessment: aField.trim() || null,
        plan: pField.trim() || null,
        status: 'in_progress',
      })
      .eq('id', encounter.id);
    setSaving(false);
    audit({ action: 'update', entity: 'encounter', entityId: encounter.id });
    push('Encounter saved');
  };

  const sign = async () => {
    if (!encounter || !active) return;
    setSaving(true);
    const supabase = getSupabase();
    await supabase
      .from('encounters')
      .update({
        chief_complaint: chief.trim() || null,
        subjective: s.trim() || null,
        objective: o.trim() || null,
        assessment: aField.trim() || null,
        plan: pField.trim() || null,
        status: 'signed',
        signed_at: new Date().toISOString(),
        signed_by: active.staff.id,
      })
      .eq('id', encounter.id);

    // Push primary diagnoses to surveillance_signals (for AI epidemic anticipation)
    if (patient) {
      const primary = diagnoses.filter((d) => d.is_primary);
      if (primary.length > 0) {
        const ageBand = ageBandFromDob(patient.date_of_birth);
        await supabase.from('surveillance_signals').insert(
          primary.map((d) => ({
            center_id: encounter.center_id,
            icd10_code: d.icd10_code,
            icd10_label: d.description,
            case_date: new Date().toISOString().slice(0, 10),
            region: patient.region ?? patient.city ?? null,
            age_band: ageBand,
            count: 1,
          })),
        );
      }
    }

    setSaving(false);
    audit({ action: 'sign', entity: 'encounter', entityId: encounter.id, metadata: { primary_dx: diagnoses.filter((d) => d.is_primary).map((d) => d.icd10_code) } });
    push('Encounter signed and contributed to surveillance');
    const { data } = await supabase.from('encounters').select('*').eq('id', encounter.id).maybeSingle();
    if (data) setEncounter(data);
  };

  const addDx = async (code: string, desc: string, isPrimary: boolean) => {
    if (!encounter) return;
    const supabase = getSupabase();
    const { data } = await supabase
      .from('diagnoses')
      .insert({
        encounter_id: encounter.id,
        center_id: encounter.center_id,
        patient_id: encounter.patient_id,
        icd10_code: code,
        description: desc,
        is_primary: isPrimary,
      })
      .select()
      .single();
    if (data) {
      setDiagnoses((s) => [data, ...s]);
      audit({ action: 'create', entity: 'diagnosis', entityId: data.id, metadata: { code, primary: isPrimary } });
    }
  };

  const removeDx = async (dxId: string) => {
    const supabase = getSupabase();
    await supabase.from('diagnoses').delete().eq('id', dxId);
    setDiagnoses((s) => s.filter((d) => d.id !== dxId));
    audit({ action: 'delete', entity: 'diagnosis', entityId: dxId });
  };

  if (!active) return null;
  if (!encounter) {
    return <div className="page"><div className="muted">Loading…</div></div>;
  }

  const readOnly = encounter.status === 'signed' && !can('encounters.sign');

  return (
    <div className="page">
      <div className="flex-row gap-8 mb-12">
        <button className="btn btn-ghost btn-sm" onClick={() => router.push('/encounters')}>
          <I.ChevronL size={12} /> Encounters
        </button>
        {patient && (
          <button className="btn btn-ghost btn-sm" onClick={() => router.push(`/patients/${patient.id}`)}>
            <I.User size={12} /> {patient.first_name} {patient.last_name}
          </button>
        )}
        <Pill variant={encounter.status}>{encounter.status}</Pill>
      </div>

      <div className="flex-row justify-between items-start mb-16">
        <div>
          <h1 className="page-title">Clinical encounter</h1>
          <div className="muted text-sm">{fmtDateTime(encounter.encounter_date)}</div>
        </div>
        <div className="flex-row gap-8">
          <button className="btn btn-outline" onClick={save} disabled={saving || readOnly}>
            <I.Note size={13} /> {saving ? 'Saving…' : 'Save draft'}
          </button>
          {can('encounters.sign') && encounter.status !== 'signed' && (
            <button className="btn btn-accent" onClick={sign} disabled={saving}>
              <I.ShieldCheck size={13} /> Sign encounter
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-h"><h3>Chief complaint</h3></div>
        <div className="card-b">
          <input
            className="w-full"
            style={{ border: '1px solid var(--line-2)', borderRadius: 8, padding: '8px 10px', fontSize: 14, width: '100%' }}
            value={chief}
            onChange={(e) => setChief(e.target.value)}
            placeholder="Why is the patient here?"
            disabled={readOnly}
          />
        </div>
      </div>

      <div className="grid-2 mt-16">
        <SoapSection title="Subjective" hint="What the patient reports — history, symptoms" value={s} onChange={setS} disabled={readOnly} />
        <SoapSection title="Objective" hint="Findings — exam, vitals, lab/imaging summary" value={o} onChange={setO} disabled={readOnly} />
        <SoapSection title="Assessment" hint="Clinical impression and differentials" value={aField} onChange={setAField} disabled={readOnly} />
        <SoapSection title="Plan" hint="Orders, prescriptions, follow-up" value={pField} onChange={setPField} disabled={readOnly} />
      </div>

      <div className="card mt-16">
        <div className="card-h">
          <h3><I.Tag size={14} /> Diagnoses (ICD-10) · {diagnoses.length}</h3>
          {!readOnly && (
            <button className="btn btn-outline btn-sm" onClick={() => setDxOpen(true)}>
              <I.Plus size={13} /> Add diagnosis
            </button>
          )}
        </div>
        <div>
          {diagnoses.length === 0 && (
            <div className="empty" style={{ padding: 24 }}>
              <I.Tag size={20} />
              <div>No diagnoses linked yet.</div>
            </div>
          )}
          {diagnoses.map((d) => (
            <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 16px', borderBottom: '1px solid var(--line)' }}>
              <div>
                <div className="mono text-sm muted">{d.icd10_code}</div>
                <div style={{ fontSize: 14, fontWeight: 500 }}>{d.description}</div>
              </div>
              <div className="flex-row gap-8 items-center">
                {d.is_primary && <Pill variant="active">Primary</Pill>}
                {!readOnly && (
                  <button className="icon-btn" onClick={() => removeDx(d.id)} data-tip="Remove">
                    <I.Trash size={14} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-16">
        <EncounterAttachments encounterId={encounter.id} centerId={encounter.center_id} />
      </div>

      <AddDxModal
        open={dxOpen}
        onClose={() => setDxOpen(false)}
        onPick={async (code, desc, primary) => {
          await addDx(code, desc, primary);
          setDxOpen(false);
        }}
      />
    </div>
  );
}

function SoapSection({
  title,
  hint,
  value,
  onChange,
  disabled,
}: {
  title: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="card">
      <div className="card-h">
        <h3>{title}</h3>
        <span className="muted text-sm">{hint}</span>
      </div>
      <div className="card-b">
        <textarea
          style={{ border: '1px solid var(--line-2)', borderRadius: 8, padding: '10px 12px', fontSize: 14, width: '100%', minHeight: 140, fontFamily: 'inherit', resize: 'vertical' }}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          placeholder={disabled ? '' : `Document ${title.toLowerCase()}…`}
        />
      </div>
    </div>
  );
}

function AddDxModal({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (code: string, desc: string, isPrimary: boolean) => void;
}) {
  const [q, setQ] = useState('');
  const [code, setCode] = useState('');
  const [desc, setDesc] = useState('');
  const [primary, setPrimary] = useState(false);
  const t = q.trim().toLowerCase();
  const filtered = ICD10_COMMON.filter((d) => !t || d.code.toLowerCase().includes(t) || d.description.toLowerCase().includes(t)).slice(0, 30);

  return (
    <Modal open={open} onClose={onClose} title="Add ICD-10 diagnosis" size="lg">
      <div className="search-bar" style={{ maxWidth: 'none' }}>
        <I.Search size={14} />
        <input placeholder="Search code or description (e.g. J18, hypertension)" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="table-wrap" style={{ maxHeight: 280, overflow: 'auto' }}>
        <table className="data">
          <tbody>
            {filtered.map((d) => (
              <tr
                key={d.code}
                style={{ cursor: 'pointer' }}
                onClick={() => { setCode(d.code); setDesc(d.description); }}
              >
                <td className="mono">{d.code}</td>
                <td>{d.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row2">
        <div className="field">
          <label>Code</label>
          <input className="mono" value={code} onChange={(e) => setCode(e.target.value)} />
        </div>
        <div className="field">
          <label>Description</label>
          <input value={desc} onChange={(e) => setDesc(e.target.value)} />
        </div>
      </div>
      <label className="flex-row gap-8" style={{ cursor: 'pointer' }}>
        <input type="checkbox" checked={primary} onChange={(e) => setPrimary(e.target.checked)} />
        <span>Mark as primary diagnosis (feeds epidemic surveillance signal)</span>
      </label>
      <div className="flex-row justify-end gap-8 mt-12">
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button
          className="btn btn-accent"
          disabled={!code.trim() || !desc.trim()}
          onClick={() => onPick(code.trim(), desc.trim(), primary)}
        >
          Add diagnosis
        </button>
      </div>
    </Modal>
  );
}

function ageBandFromDob(dob: string | null): string {
  if (!dob) return 'unknown';
  const birth = new Date(dob);
  const now = new Date();
  let years = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) years--;
  if (years < 5) return '0-4';
  if (years < 18) return '5-17';
  if (years < 30) return '18-29';
  if (years < 45) return '30-44';
  if (years < 60) return '45-59';
  if (years < 75) return '60-74';
  return '75+';
}
