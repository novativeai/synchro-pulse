import type { SVGProps } from 'react';

interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  size?: number;
}

const IconBase = ({ size = 18, children, ...rest }: IconProps & { children: React.ReactNode }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...rest}
  >
    {children}
  </svg>
);

export const I = {
  // Brand
  Pulse: (p: IconProps) => (
    <IconBase {...p}>
      <path d="M2 12h4l2-6 4 12 3-8 2 4h5" />
    </IconBase>
  ),
  Heart: (p: IconProps) => (
    <IconBase {...p}>
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z" />
    </IconBase>
  ),
  // Generic chrome
  Search: (p: IconProps) => (<IconBase {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></IconBase>),
  Plus: (p: IconProps) => (<IconBase {...p}><path d="M12 5v14M5 12h14" /></IconBase>),
  Minus: (p: IconProps) => (<IconBase {...p}><path d="M5 12h14" /></IconBase>),
  X: (p: IconProps) => (<IconBase {...p}><path d="M6 6 18 18M18 6 6 18" /></IconBase>),
  Check: (p: IconProps) => (<IconBase {...p}><path d="m5 12 4 4L19 6" /></IconBase>),
  CheckCircle: (p: IconProps) => (<IconBase {...p}><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></IconBase>),
  Chevron: (p: IconProps) => (<IconBase {...p}><path d="m6 9 6 6 6-6" /></IconBase>),
  ChevronR: (p: IconProps) => (<IconBase {...p}><path d="m9 6 6 6-6 6" /></IconBase>),
  ChevronL: (p: IconProps) => (<IconBase {...p}><path d="m15 6-6 6 6 6" /></IconBase>),
  ChevronUp: (p: IconProps) => (<IconBase {...p}><path d="m6 15 6-6 6 6" /></IconBase>),
  More: (p: IconProps) => (<IconBase {...p}><circle cx="5" cy="12" r="1.2" fill="currentColor" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /><circle cx="19" cy="12" r="1.2" fill="currentColor" /></IconBase>),
  External: (p: IconProps) => (<IconBase {...p}><path d="M7 17 17 7" /><path d="M9 7h8v8" /></IconBase>),
  Copy: (p: IconProps) => (<IconBase {...p}><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></IconBase>),
  Edit: (p: IconProps) => (<IconBase {...p}><path d="M4 20h4l10-10-4-4L4 16Z" /><path d="m13.5 6.5 4 4" /></IconBase>),
  Trash: (p: IconProps) => (<IconBase {...p}><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="m5 6 1 14a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-14" /><path d="M10 11v6M14 11v6" /></IconBase>),
  Filter: (p: IconProps) => (<IconBase {...p}><path d="M3 5h18l-7 9v6l-4-2v-4Z" /></IconBase>),
  Sort: (p: IconProps) => (<IconBase {...p}><path d="M8 4v16m0 0-3-3m3 3 3-3M16 20V4m0 0-3 3m3-3 3 3" /></IconBase>),
  Refresh: (p: IconProps) => (<IconBase {...p}><path d="M3 12a9 9 0 0 1 15.5-6.2" /><path d="M21 4v5h-5" /><path d="M21 12a9 9 0 0 1-15.5 6.2" /><path d="M3 20v-5h5" /></IconBase>),
  Download: (p: IconProps) => (<IconBase {...p}><path d="M12 3v12m0 0 4-4m-4 4-4-4" /><path d="M5 21h14" /></IconBase>),
  Upload: (p: IconProps) => (<IconBase {...p}><path d="M12 21V9m0 0 4 4m-4-4-4 4" /><path d="M5 3h14" /></IconBase>),
  Eye: (p: IconProps) => (<IconBase {...p}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></IconBase>),
  EyeOff: (p: IconProps) => (<IconBase {...p}><path d="M2 2l20 20" /><path d="M6.7 6.7C4.2 8.2 2 12 2 12s3.5 7 10 7c2.3 0 4.3-.8 5.9-1.9" /><path d="M9.5 5.1A11 11 0 0 1 12 5c6.5 0 10 7 10 7-.7 1.4-1.7 2.7-2.9 3.8" /></IconBase>),
  Lock: (p: IconProps) => (<IconBase {...p}><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></IconBase>),
  Bell: (p: IconProps) => (<IconBase {...p}><path d="M18 16v-5a6 6 0 1 0-12 0v5l-2 2h16Z" /><path d="M10 21h4" /></IconBase>),
  Help: (p: IconProps) => (<IconBase {...p}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 3.5" /><circle cx="12" cy="17" r="0.6" fill="currentColor" /></IconBase>),
  Gear: (p: IconProps) => (<IconBase {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1A2 2 0 1 1 4.3 17l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1A2 2 0 1 1 7 4.3l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1A2 2 0 1 1 19.7 7l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></IconBase>),
  Sparkle: (p: IconProps) => (<IconBase {...p}><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></IconBase>),
  // Domain
  Home: (p: IconProps) => (<IconBase {...p}><path d="m3 11 9-7 9 7v9a2 2 0 0 1-2 2h-4v-7h-6v7H5a2 2 0 0 1-2-2Z" /></IconBase>),
  Users: (p: IconProps) => (<IconBase {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M17 11a3 3 0 0 0 0-6" /><path d="M22 20a5 5 0 0 0-5-5" /></IconBase>),
  User: (p: IconProps) => (<IconBase {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></IconBase>),
  Calendar: (p: IconProps) => (<IconBase {...p}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 9h18M8 3v4M16 3v4" /></IconBase>),
  Clipboard: (p: IconProps) => (<IconBase {...p}><rect x="6" y="4" width="12" height="18" rx="2" /><path d="M9 4h6v2H9z" /><path d="M9 12h6M9 16h4" /></IconBase>),
  Stethoscope: (p: IconProps) => (<IconBase {...p}><path d="M6 3v6a4 4 0 0 0 8 0V3" /><path d="M6 3H4M14 3h2" /><path d="M10 13v3a4 4 0 0 0 8 0v-2" /><circle cx="18" cy="11" r="2" /></IconBase>),
  Flask: (p: IconProps) => (<IconBase {...p}><path d="M9 3h6" /><path d="M10 3v6L4 20a1 1 0 0 0 1 1.4h14a1 1 0 0 0 1-1.4L14 9V3" /></IconBase>),
  Xray: (p: IconProps) => (<IconBase {...p}><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 12h18M12 3v18" /><circle cx="8" cy="8" r="1" /><circle cx="16" cy="16" r="1" /></IconBase>),
  Pill: (p: IconProps) => (<IconBase {...p}><path d="M10.5 20.5a6 6 0 1 1 8.5-8.5L11 21a6 6 0 0 1-.5-.5z" /><path d="M8 8l8 8" /></IconBase>),
  Receipt: (p: IconProps) => (<IconBase {...p}><path d="M4 4h16v18l-3-2-3 2-3-2-3 2-4-2Z" /><path d="M8 9h8M8 13h8M8 17h4" /></IconBase>),
  Activity: (p: IconProps) => (<IconBase {...p}><path d="M22 12h-4l-3 9L9 3l-3 9H2" /></IconBase>),
  Brain: (p: IconProps) => (<IconBase {...p}><path d="M9 4a3 3 0 0 0-3 3v0a3 3 0 0 0-3 3 3 3 0 0 0 1.5 2.6A3 3 0 0 0 3 16a3 3 0 0 0 3 3 3 3 0 0 0 6 0V4Z" /><path d="M15 4a3 3 0 0 1 3 3v0a3 3 0 0 1 3 3 3 3 0 0 1-1.5 2.6A3 3 0 0 1 21 16a3 3 0 0 1-3 3 3 3 0 0 1-6 0V4Z" /></IconBase>),
  Microscope: (p: IconProps) => (<IconBase {...p}><path d="M6 18h12" /><path d="M14 4l-4 4 2 2 4-4-2-2Z" /><path d="M10 8l-4 4 2 2" /><path d="M8 14a4 4 0 0 0 8 0" /></IconBase>),
  Database: (p: IconProps) => (<IconBase {...p}><ellipse cx="12" cy="5" rx="8" ry="3" /><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5" /><path d="M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" /></IconBase>),
  Shield: (p: IconProps) => (<IconBase {...p}><path d="M12 2 4 5v6c0 5 3.5 9.6 8 11 4.5-1.4 8-6 8-11V5l-8-3Z" /></IconBase>),
  ShieldCheck: (p: IconProps) => (<IconBase {...p}><path d="M12 2 4 5v6c0 5 3.5 9.6 8 11 4.5-1.4 8-6 8-11V5l-8-3Z" /><path d="m9 12 2 2 4-4" /></IconBase>),
  Building: (p: IconProps) => (<IconBase {...p}><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M8 7h2M14 7h2M8 11h2M14 11h2M8 15h2M14 15h2" /></IconBase>),
  Phone: (p: IconProps) => (<IconBase {...p}><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.95.36 1.88.7 2.77a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.31-1.31a2 2 0 0 1 2.11-.45c.89.34 1.82.57 2.77.7A2 2 0 0 1 22 16.92Z" /></IconBase>),
  Mail: (p: IconProps) => (<IconBase {...p}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></IconBase>),
  MapPin: (p: IconProps) => (<IconBase {...p}><path d="M12 22s-7-6-7-12a7 7 0 1 1 14 0c0 6-7 12-7 12Z" /><circle cx="12" cy="10" r="2.5" /></IconBase>),
  AlertTriangle: (p: IconProps) => (<IconBase {...p}><path d="M12 3 2 21h20Z" /><path d="M12 10v5M12 18h0" /></IconBase>),
  AlertCircle: (p: IconProps) => (<IconBase {...p}><circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16h0" /></IconBase>),
  Info: (p: IconProps) => (<IconBase {...p}><circle cx="12" cy="12" r="9" /><path d="M12 8h0M11 12h1v5h1" /></IconBase>),
  Note: (p: IconProps) => (<IconBase {...p}><path d="M6 3h9l5 5v13H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M15 3v5h5" /></IconBase>),
  Folder: (p: IconProps) => (<IconBase {...p}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></IconBase>),
  Globe: (p: IconProps) => (<IconBase {...p}><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3a14 14 0 0 1 0 18 14 14 0 0 1 0-18" /></IconBase>),
  Thermometer: (p: IconProps) => (<IconBase {...p}><path d="M14 4a2 2 0 0 0-4 0v10.5a4 4 0 1 0 4 0Z" /></IconBase>),
  Clock: (p: IconProps) => (<IconBase {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></IconBase>),
  Tag: (p: IconProps) => (<IconBase {...p}><path d="M20.6 13.4 13 21l-9-9V4h8l8.6 8.6a1 1 0 0 1 0 1.4Z" /><circle cx="8" cy="8" r="1.2" fill="currentColor" /></IconBase>),
  Send: (p: IconProps) => (<IconBase {...p}><path d="M22 2 11 13" /><path d="m22 2-7 20-4-9-9-4 20-7Z" /></IconBase>),
  Wave: (p: IconProps) => (<IconBase {...p}><path d="M2 12c2 0 2-4 4-4s2 8 4 8 2-12 4-12 2 12 4 12 2-4 4-4" /></IconBase>),
  Layers: (p: IconProps) => (<IconBase {...p}><path d="m12 2 10 6-10 6L2 8Z" /><path d="m2 16 10 6 10-6" /><path d="m2 12 10 6 10-6" /></IconBase>),
  TrendingUp: (p: IconProps) => (<IconBase {...p}><path d="M3 17 9 11l4 4 8-8" /><path d="M14 7h7v7" /></IconBase>),
};

export type IconKey = keyof typeof I;
