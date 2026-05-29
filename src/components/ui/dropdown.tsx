'use client';

import { useEffect, useRef, useState } from 'react';

interface DropdownProps {
  trigger: React.ReactNode;
  align?: 'left' | 'right';
  menuStyle?: React.CSSProperties;
  children: (close: () => void) => React.ReactNode;
}

export function Dropdown({ trigger, align = 'left', menuStyle, children }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const close = () => setOpen(false);
  return (
    <span ref={wrap} style={{ position: 'relative', display: 'inline-flex' }}>
      <span onClick={() => setOpen((o) => !o)}>{trigger}</span>
      {open && (
        <div
          className="menu"
          style={{
            top: 'calc(100% + 6px)',
            [align === 'right' ? 'right' : 'left']: 0,
            ...menuStyle,
          }}
        >
          {children(close)}
        </div>
      )}
    </span>
  );
}
