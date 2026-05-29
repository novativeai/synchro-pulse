'use client';

import { useEffect, useRef } from 'react';
import { useToast } from '@/components/ui/toast';
import type { SurveillanceSignal } from '@/lib/database.types';
import { getSupabase } from '@/lib/supabase/client';
import { useAuth } from '@/store/auth';

/**
 * Global subscriber for the active center's surveillance_signals stream.
 * When N new signals for the same ICD-10 code arrive within a short window,
 * we surface a "potential outbreak" toast. Patient identifiers never enter
 * this stream — only ICD code + region + age band.
 */
const WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const TRIGGER_COUNT = 3;

export function RealtimeWatcher() {
  const { active } = useAuth();
  const { push } = useToast();
  const buffer = useRef<Map<string, number[]>>(new Map());

  useEffect(() => {
    if (!active) return;
    const supabase = getSupabase();
    const centerId = active.center.id;

    const channel = supabase
      .channel(`surveillance-${centerId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'synchro', table: 'surveillance_signals', filter: `center_id=eq.${centerId}` },
        (payload) => {
          const s = payload.new as SurveillanceSignal;
          if (!s.icd10_code) return;
          const now = Date.now();
          const arr = (buffer.current.get(s.icd10_code) ?? []).filter((t) => now - t < WINDOW_MS);
          arr.push(now);
          buffer.current.set(s.icd10_code, arr);
          if (arr.length >= TRIGGER_COUNT) {
            push(`Outbreak signal: ${arr.length} new ${s.icd10_label ?? s.icd10_code} cases in ${Math.round(WINDOW_MS / 60_000)} min`, { variant: 'danger' });
            buffer.current.set(s.icd10_code, []); // reset to avoid spamming
          }
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [active, push]);

  return null;
}
