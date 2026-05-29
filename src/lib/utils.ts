export function cls(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '??';
  return ((parts[0][0] ?? '') + (parts[parts.length - 1]?.[0] ?? '')).toUpperCase();
}

export function colorFromString(s: string): string {
  const palette = ['#0B6F62', '#3B4FB4', '#B5346B', '#B4791A', '#6044C9', '#2C5FA8', '#C53E47', '#1F8A5B'];
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

export function fmtDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function fmtDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function fmtTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export function fmtAge(dob: string | null | undefined): string {
  if (!dob) return '—';
  const birth = new Date(dob);
  if (isNaN(birth.getTime())) return '—';
  const now = new Date();
  let years = now.getFullYear() - birth.getFullYear();
  const m = now.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) years--;
  if (years < 1) {
    const months = (now.getFullYear() - birth.getFullYear()) * 12 + m;
    return `${months} mo`;
  }
  return `${years} yr`;
}

export function fmtMoney(value: number | null | undefined, currency = 'USD'): string {
  if (value == null) return '—';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
}

export function fmtCount(value: number | null | undefined): string {
  if (value == null) return '0';
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(value);
}

export function ageBand(dob: string | null | undefined): string {
  if (!dob) return 'unknown';
  const age = parseInt(fmtAge(dob));
  if (isNaN(age)) return 'unknown';
  if (age < 5) return '0-4';
  if (age < 18) return '5-17';
  if (age < 30) return '18-29';
  if (age < 45) return '30-44';
  if (age < 60) return '45-59';
  if (age < 75) return '60-74';
  return '75+';
}

export function abnormalFlag(value: number | null, low: number | null, high: number | null): string | null {
  if (value == null) return null;
  if (low != null && value < low) {
    if (value < low * 0.7) return 'LL';
    return 'L';
  }
  if (high != null && value > high) {
    if (value > high * 1.3) return 'HH';
    return 'H';
  }
  return null;
}

export function generateMRN(): string {
  // Medical record number: 8-digit zero-padded, prefixed SP- for Synchro Pulse
  const n = Math.floor(Math.random() * 100_000_000);
  return `SP-${n.toString().padStart(8, '0')}`;
}

export function generateInvoiceNumber(): string {
  const yr = new Date().getFullYear();
  const n = Math.floor(Math.random() * 100_000);
  return `INV-${yr}-${n.toString().padStart(5, '0')}`;
}

export function bmiCategory(bmi: number): { label: string; color: string } {
  if (bmi < 18.5) return { label: 'Underweight', color: 'var(--info)' };
  if (bmi < 25) return { label: 'Normal', color: 'var(--success)' };
  if (bmi < 30) return { label: 'Overweight', color: 'var(--warn)' };
  return { label: 'Obese', color: 'var(--danger)' };
}

export function isOverdue(due: string | null | undefined): boolean {
  if (!due) return false;
  return new Date(due).getTime() < Date.now();
}

export function relativeTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  const diff = (Date.now() - d.getTime()) / 1000;
  if (Math.abs(diff) < 60) return 'just now';
  if (Math.abs(diff) < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (Math.abs(diff) < 86_400) return `${Math.floor(diff / 3600)}h ago`;
  if (Math.abs(diff) < 604_800) return `${Math.floor(diff / 86_400)}d ago`;
  return fmtDate(d);
}
