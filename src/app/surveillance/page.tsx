'use client';

import { useEffect, useMemo, useState } from 'react';
import { I } from '@/components/ui/icons';
import { useToast } from '@/components/ui/toast';
import { audit } from '@/lib/audit';
import type { SurveillanceSignal } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { useAuth } from '@/store/auth';

type Bucketed = Map<string, Map<string, number>>; // icd10_code -> day_iso -> count

const RANGES: { label: string; days: number }[] = [
  { label: '14 days', days: 14 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
  { label: '180 days', days: 180 },
];

function heatLevel(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0;
  const pct = value / max;
  if (pct < 0.1) return 1;
  if (pct < 0.3) return 2;
  if (pct < 0.5) return 3;
  if (pct < 0.8) return 4;
  return 5;
}

function dayIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function dailyMean(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

function stdDev(values: number[], mean: number): number {
  if (values.length < 2) return 0;
  const v = values.reduce((s, x) => s + (x - mean) ** 2, 0) / (values.length - 1);
  return Math.sqrt(v);
}

export default function SurveillancePage() {
  const { active, can } = useAuth();
  const { push } = useToast();
  const [signals, setSignals] = useState<SurveillanceSignal[]>([]);
  const [daysBack, setDaysBack] = useState(14);
  const [exporting, setExporting] = useState(false);

  const load = useMemo(() => async () => {
    if (!active) return;
    const since = new Date();
    since.setDate(since.getDate() - daysBack);
    const supabase = getSupabase();
    const { data } = await supabase
      .from('surveillance_signals')
      .select('*')
      .eq('center_id', active.center.id)
      .gte('case_date', since.toISOString().slice(0, 10))
      .order('case_date');
    setSignals(data ?? []);
  }, [active, daysBack]);

  useEffect(() => {
    load();
  }, [load]);

  // Live refresh on new signals.
  useEffect(() => {
    if (!active) return;
    const supabase = getSupabase();
    const channel = supabase
      .channel(`surveillance-page-${active.center.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'synchro', table: 'surveillance_signals', filter: `center_id=eq.${active.center.id}` },
        () => { load(); },
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [active, load]);

  if (!active) return null;

  const DAYS_BACK = daysBack;

  const csvExport = () => {
    setExporting(true);
    const header = ['case_date', 'icd10_code', 'icd10_label', 'region', 'age_band', 'count'];
    const rows = signals.map((s) => [
      s.case_date,
      s.icd10_code,
      (s.icd10_label ?? '').replace(/"/g, '""'),
      (s.region ?? '').replace(/"/g, '""'),
      s.age_band ?? '',
      String(s.count),
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((v) => /[,"\n]/.test(v) ? `"${v}"` : v).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `surveillance-${active.center.name.replace(/[^\w]/g, '_')}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    audit({ action: 'export', entity: 'surveillance', metadata: { signals: signals.length, days: daysBack, format: 'csv' } });
    setExporting(false);
    push(`Exported ${signals.length} de-identified signals (no PHI)`);
  };


  // Bucket signals by ICD code and by day
  const bucketed: Bucketed = new Map();
  const labels = new Map<string, string>();
  for (const s of signals) {
    if (!bucketed.has(s.icd10_code)) bucketed.set(s.icd10_code, new Map());
    const dayMap = bucketed.get(s.icd10_code)!;
    dayMap.set(s.case_date, (dayMap.get(s.case_date) ?? 0) + s.count);
    if (s.icd10_label && !labels.has(s.icd10_code)) labels.set(s.icd10_code, s.icd10_label);
  }

  const days: Date[] = [];
  for (let i = DAYS_BACK - 1; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    days.push(d);
  }

  const codes = Array.from(bucketed.keys()).sort((a, b) => {
    const sumA = Array.from(bucketed.get(a)!.values()).reduce((s, v) => s + v, 0);
    const sumB = Array.from(bucketed.get(b)!.values()).reduce((s, v) => s + v, 0);
    return sumB - sumA;
  });

  // Anomalies: latest 3 days > mean(prev 11 days) + 2 * stddev
  const anomalies: Array<{ code: string; label: string; day: string; value: number; baseline: number }> = [];
  for (const code of codes) {
    const dayMap = bucketed.get(code)!;
    const values = days.map((d) => dayMap.get(dayIso(d)) ?? 0);
    const baselineValues = values.slice(0, values.length - 3);
    if (baselineValues.length < 5) continue;
    const mean = dailyMean(baselineValues);
    const sd = stdDev(baselineValues, mean);
    const threshold = mean + Math.max(2 * sd, 2);
    for (let i = values.length - 3; i < values.length; i++) {
      if (values[i] > threshold) {
        anomalies.push({
          code,
          label: labels.get(code) ?? code,
          day: dayIso(days[i]),
          value: values[i],
          baseline: mean,
        });
      }
    }
  }

  const maxValue = signals.reduce((m, s) => Math.max(m, s.count), 1);

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Epidemic Surveillance</h1>
          <div className="page-sub">Case signals from signed encounters · {signals.length} signals · last {DAYS_BACK} days · live</div>
        </div>
        <div className="flex-row gap-8">
          <div className="pill-tabs">
            {RANGES.map((r) => (
              <button key={r.days} className={`pill-tab ${daysBack === r.days ? 'active' : ''}`} onClick={() => setDaysBack(r.days)}>
                {r.label}
              </button>
            ))}
          </div>
          {can('surveillance.export') && (
            <button className="btn btn-outline" onClick={csvExport} disabled={exporting || signals.length === 0}>
              <I.Download size={13} /> {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
          )}
        </div>
      </div>

      <div className="grid-3 mt-16">
        <div className="kpi"><div className="k-label">Codes tracked</div><div className="k-value">{codes.length}</div></div>
        <div className="kpi"><div className="k-label">Signals total</div><div className="k-value">{signals.reduce((s, x) => s + x.count, 0)}</div></div>
        <div className="kpi"><div className="k-label">Anomaly flags</div><div className="k-value" style={{ color: anomalies.length ? 'var(--pulse)' : undefined }}>{anomalies.length}</div></div>
      </div>

      {anomalies.length > 0 && (
        <div className="card mt-16" style={{ borderColor: 'var(--pulse-soft)' }}>
          <div className="card-h">
            <h3 style={{ color: 'var(--pulse-ink)' }}><I.AlertTriangle size={14} /> Anomalies detected</h3>
          </div>
          <div className="card-b">
            {anomalies.map((a, i) => (
              <div key={i} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between' }}>
                <div>
                  <div style={{ fontWeight: 500 }}>{a.label}</div>
                  <div className="muted text-sm mono">{a.code} · {a.day}</div>
                </div>
                <div className="mono text-sm">
                  {a.value} cases <span className="muted">(baseline {a.baseline.toFixed(1)})</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card mt-16">
        <div className="card-h">
          <h3>Heat map · cases per day</h3>
          <span className="muted text-sm">Last {DAYS_BACK} days · per ICD-10 code</span>
        </div>
        <div className="card-b" style={{ overflowX: 'auto' }}>
          {codes.length === 0 && (
            <div className="empty" style={{ padding: 28 }}>
              <I.Activity size={28} />
              <div>No signals yet. Sign clinical encounters with primary ICD-10 diagnoses to contribute.</div>
            </div>
          )}
          {codes.length > 0 && (
            <>
              <div className="heat-row" style={{ gridTemplateColumns: `200px repeat(${DAYS_BACK}, 1fr)` }}>
                <div></div>
                {days.map((d) => (
                  <div key={d.toISOString()} className="muted text-sm mono" style={{ textAlign: 'center', padding: '0 2px' }}>{d.getDate()}</div>
                ))}
              </div>
              {codes.map((code) => {
                const dayMap = bucketed.get(code)!;
                return (
                  <div key={code} className="heat-row" style={{ gridTemplateColumns: `200px repeat(${DAYS_BACK}, 1fr)` }}>
                    <div className="h-label">
                      <div style={{ fontWeight: 500, fontSize: 13 }}>{labels.get(code) ?? code}</div>
                      <div className="muted text-sm mono">{code}</div>
                    </div>
                    {days.map((d) => {
                      const v = dayMap.get(dayIso(d)) ?? 0;
                      const level = heatLevel(v, maxValue);
                      const isAnomaly = anomalies.some((a) => a.code === code && a.day === dayIso(d));
                      return (
                        <div
                          key={d.toISOString()}
                          className={`heat-cell h-${isAnomaly ? 'anomaly' : level}`}
                          data-tip={v > 0 ? `${v} cases on ${dayIso(d)}` : undefined}
                        />
                      );
                    })}
                  </div>
                );
              })}
              <div className="flex-row gap-6 mt-16 muted text-sm">
                <span>Less</span>
                <div className="heat-cell h-1" style={{ width: 16 }} />
                <div className="heat-cell h-2" style={{ width: 16 }} />
                <div className="heat-cell h-3" style={{ width: 16 }} />
                <div className="heat-cell h-4" style={{ width: 16 }} />
                <div className="heat-cell h-5" style={{ width: 16 }} />
                <span>More</span>
                <div className="heat-cell h-anomaly" style={{ width: 16, marginLeft: 16 }} />
                <span>Anomaly</span>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="ai-panel mt-16">
        <h4><I.Brain size={14} /> What happens next</h4>
        <div className="text-sm" style={{ lineHeight: 1.55 }}>
          These signals stream into the federated training pool. Across centers,
          spikes in shared ICD-10 codes (e.g. U07.1 / influenza) trigger
          early-warning models that surface in the Dashboard and the AI Data Lake.
          Patient identifiers are stripped before federation.
        </div>
      </div>
    </div>
  );
}
