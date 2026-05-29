'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { I } from '@/components/ui/icons';
import { useAuth } from '@/store/auth';

const CLINICAL = ['/patients', '/appointments', '/encounters', '/vitals', '/immunizations'];
const DIAGNOSTICS = ['/labs', '/imaging'];
const OPS = ['/prescriptions', '/mar', '/pharmacy', '/billing'];
const INTEL = ['/surveillance', '/ai-data'];

export function Sidebar() {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const { can } = useAuth();
  const [drawer, setDrawer] = useState<string | null>(null);

  const inClinical = CLINICAL.some((p) => pathname.startsWith(p));
  const inDiagnostics = DIAGNOSTICS.some((p) => pathname.startsWith(p));
  const inOps = OPS.some((p) => pathname.startsWith(p));
  const inIntel = INTEL.some((p) => pathname.startsWith(p));

  const go = (path: string) => {
    setDrawer(null);
    router.push(path);
  };

  return (
    <>
      <div className="sidebar">
        <button
          className={`sb-btn ${pathname === '/' ? 'active' : ''}`}
          data-tip="Dashboard"
          onClick={() => go('/')}
        >
          <I.Home size={18} />
        </button>
        <div className="sb-divider" />

        <button
          className={`sb-btn ${inClinical ? 'active' : ''}`}
          data-tip="Clinical"
          onClick={() => setDrawer(drawer === 'clinical' ? null : 'clinical')}
        >
          <I.Stethoscope size={18} />
        </button>

        <button
          className={`sb-btn ${inDiagnostics ? 'active' : ''}`}
          data-tip="Diagnostics"
          onClick={() => setDrawer(drawer === 'diagnostics' ? null : 'diagnostics')}
        >
          <I.Microscope size={18} />
        </button>

        <button
          className={`sb-btn ${inOps ? 'active' : ''}`}
          data-tip="Operations"
          onClick={() => setDrawer(drawer === 'ops' ? null : 'ops')}
        >
          <I.Pill size={18} />
        </button>

        <button
          className={`sb-btn ${inIntel ? 'active' : ''}`}
          data-tip="Intelligence"
          onClick={() => setDrawer(drawer === 'intel' ? null : 'intel')}
        >
          <I.Brain size={18} />
        </button>

        <div className="sb-divider" />
        {can('staff.read') && (
          <button
            className={`sb-btn ${pathname.startsWith('/staff') ? 'active' : ''}`}
            data-tip="Staff"
            onClick={() => go('/staff')}
          >
            <I.Users size={18} />
          </button>
        )}

        <div style={{ flex: 1 }} />
        {can('audit.read') && (
          <button
            className={`sb-btn ${pathname.startsWith('/audit') ? 'active' : ''}`}
            data-tip="Audit log"
            onClick={() => go('/audit')}
          >
            <I.ShieldCheck size={18} />
          </button>
        )}
        <button
          className={`sb-btn ${pathname.startsWith('/settings') ? 'active' : ''}`}
          data-tip="Settings"
          onClick={() => go('/settings')}
        >
          <I.Gear size={18} />
        </button>
      </div>

      {drawer === 'clinical' && (
        <div className="sidebar-drawer" onMouseLeave={() => setDrawer(null)}>
          <h4>Clinical</h4>
          <a onClick={() => go('/patients')}>Patients</a>
          <a onClick={() => go('/appointments')}>Appointments</a>
          <a onClick={() => go('/encounters')}>Encounters</a>
          <a onClick={() => go('/vitals')}>Vitals</a>
          {can('immunizations.read') && <a onClick={() => go('/immunizations')}>Immunizations</a>}
        </div>
      )}
      {drawer === 'diagnostics' && (
        <div className="sidebar-drawer" onMouseLeave={() => setDrawer(null)}>
          <h4>Diagnostics</h4>
          <a onClick={() => go('/labs')}>Lab Results</a>
          <a onClick={() => go('/imaging')}>Imaging Studies</a>
        </div>
      )}
      {drawer === 'ops' && (
        <div className="sidebar-drawer" onMouseLeave={() => setDrawer(null)}>
          <h4>Operations</h4>
          <a onClick={() => go('/prescriptions')}>Prescriptions</a>
          {can('mar.read') && <a onClick={() => go('/mar')}>Medication Admin (MAR)</a>}
          {can('pharmacy.read') && <a onClick={() => go('/pharmacy')}>Pharmacy</a>}
          {can('billing.read') && <a onClick={() => go('/billing')}>Billing</a>}
        </div>
      )}
      {drawer === 'intel' && (
        <div className="sidebar-drawer" onMouseLeave={() => setDrawer(null)}>
          <h4>Intelligence</h4>
          {can('surveillance.read') && <a onClick={() => go('/surveillance')}>Epidemic Surveillance</a>}
          {can('ai.read') && <a onClick={() => go('/ai-data')}>AI Data Lake</a>}
        </div>
      )}
    </>
  );
}
