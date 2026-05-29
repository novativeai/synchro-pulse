'use client';

import { useEffect } from 'react';
import { I } from './icons';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  size?: 'default' | 'lg' | 'xl';
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function Modal({ open, onClose, title, size = 'default', children, footer }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  const sizeCls = size === 'xl' ? 'xl' : size === 'lg' ? 'lg' : '';
  return (
    <div className="modal-scrim" onClick={onClose}>
      <div className={`modal ${sizeCls}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-h">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <I.X size={16} />
          </button>
        </div>
        <div className="modal-b">{children}</div>
        {footer && <div className="modal-f">{footer}</div>}
      </div>
    </div>
  );
}
