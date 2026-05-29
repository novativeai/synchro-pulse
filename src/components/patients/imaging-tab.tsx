'use client';

import { useRouter } from 'next/navigation';
import { I } from '@/components/ui/icons';
import { Pill } from '@/components/ui/pill';
import type { ImagingStudy, Patient } from '@/lib/database.types';
import { fmtDateTime } from '@/lib/utils';

interface PatientImagingProps {
  studies: ImagingStudy[];
  patient: Patient;
  onChange: () => void;
}

export function PatientImaging({ studies, patient }: PatientImagingProps) {
  const router = useRouter();
  return (
    <div className="mt-16">
      <div className="flex-row justify-between mb-12">
        <div className="kicker">{studies.length} studies</div>
        <button
          className="btn btn-outline btn-sm"
          onClick={() => router.push(`/imaging?new=1&patient=${patient.id}`)}
        >
          <I.Plus size={13} /> Order imaging
        </button>
      </div>
      <div className="table-wrap">
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr><th>Date</th><th>Modality</th><th>Body part</th><th>Status</th><th>AI findings</th></tr>
            </thead>
            <tbody>
              {studies.length === 0 && <tr className="empty-row"><td colSpan={5}>No imaging studies yet.</td></tr>}
              {studies.map((s) => (
                <tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => router.push(`/imaging/${s.id}`)}>
                  <td className="mono muted">{fmtDateTime(s.created_at)}</td>
                  <td><a className="row-link">{s.modality.toUpperCase()}</a></td>
                  <td>{s.body_part ?? '—'}</td>
                  <td><Pill variant={s.status}>{s.status}</Pill></td>
                  <td>
                    {s.ai_findings ? <Pill variant="active">AI tagged</Pill> : <span className="muted text-sm">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
