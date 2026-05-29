import { colorFromString } from '@/lib/utils';

interface AvatarProps {
  name?: string | null;
  initials?: string | null;
  color?: string | null;
  size?: 'sm' | 'md' | 'lg';
  square?: boolean;
}

export function Avatar({ name, initials, color, size = 'sm', square }: AvatarProps) {
  const text = (initials ?? (name ? name.slice(0, 2).toUpperCase() : '??')) || '??';
  const bg = color ?? colorFromString(name ?? text);
  const cls = ['avatar', size === 'md' ? 'md' : size === 'lg' ? 'lg' : '', square ? 'sq' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <span className={cls} style={{ background: bg }}>
      {text}
    </span>
  );
}
