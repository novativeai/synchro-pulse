'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { audit } from '@/lib/audit';
import type { Center, RoleKey, Staff } from '@/lib/database.types';
import { can, type Permission, rolesToPermissions } from '@/lib/rbac';
import { getSupabase } from '@/lib/supabase/client';
import { colorFromString, initials as makeInitials } from '@/lib/utils';

export interface SessionUser {
  id: string;
  email: string;
}

export interface ActiveStaff {
  staff: Staff;
  center: Center;
  roles: RoleKey[];
}

interface AuthState {
  loading: boolean;
  user: SessionUser | null;
  active: ActiveStaff | null;
  centers: Array<{ staff: Staff; center: Center; roles: RoleKey[] }>;
}

interface AuthCtx extends AuthState {
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signUp: (name: string, email: string, password: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  switchCenter: (centerId: string) => Promise<void>;
  refresh: () => Promise<void>;
  can: (p: Permission) => boolean;
}

const Ctx = createContext<AuthCtx | null>(null);

async function loadActive(userId: string): Promise<{
  centers: Array<{ staff: Staff; center: Center; roles: RoleKey[] }>;
  active: ActiveStaff | null;
}> {
  const supabase = getSupabase();
  const { data: staffRows, error: staffErr } = await supabase
    .from('staff')
    .select('*')
    .eq('user_id', userId)
    .eq('active', true);

  if (staffErr || !staffRows || staffRows.length === 0) {
    return { centers: [], active: null };
  }

  const centerIds = Array.from(new Set(staffRows.map((s) => s.center_id)));
  const staffIds = staffRows.map((s) => s.id);

  const [{ data: centerRows }, { data: roleRows }] = await Promise.all([
    supabase.from('centers').select('*').in('id', centerIds),
    supabase.from('role_assignments').select('staff_id, role').in('staff_id', staffIds),
  ]);

  const centersById = new Map((centerRows ?? []).map((c) => [c.id, c]));
  const rolesByStaff = new Map<string, RoleKey[]>();
  for (const r of roleRows ?? []) {
    const list = rolesByStaff.get(r.staff_id) ?? [];
    list.push(r.role);
    rolesByStaff.set(r.staff_id, list);
  }

  const memberships = staffRows
    .map((s) => {
      const c = centersById.get(s.center_id);
      if (!c) return null;
      return { staff: s, center: c, roles: rolesByStaff.get(s.id) ?? [] };
    })
    .filter((x): x is { staff: Staff; center: Center; roles: RoleKey[] } => x !== null);

  const preferredId = typeof window !== 'undefined' ? localStorage.getItem('sp.activeCenterId') : null;
  const active = memberships.find((m) => m.center.id === preferredId) ?? memberships[0] ?? null;

  return { centers: memberships, active };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ loading: true, user: null, active: null, centers: [] });

  const reload = useCallback(async (userId: string, email: string) => {
    const { centers, active } = await loadActive(userId);
    setState({ loading: false, user: { id: userId, email }, active, centers });
  }, []);

  useEffect(() => {
    const supabase = getSupabase();
    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      if (data.session?.user) {
        await reload(data.session.user.id, data.session.user.email ?? '');
      } else {
        setState({ loading: false, user: null, active: null, centers: [] });
      }
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      if (!session?.user) {
        setState({ loading: false, user: null, active: null, centers: [] });
        return;
      }
      const u = session.user;
      setTimeout(() => {
        if (mounted) reload(u.id, u.email ?? '');
      }, 0);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [reload]);

  const signIn = useCallback<AuthCtx['signIn']>(async (email, password) => {
    const supabase = getSupabase();
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return { error: error.message };
    audit({ action: 'sign_in', entity: 'auth' });
    return {};
  }, []);

  const signUp = useCallback<AuthCtx['signUp']>(async (name, email, password) => {
    const supabase = getSupabase();
    const trimmed = name.trim();
    if (!trimmed) return { error: 'Name is required' };
    if (password.length < 6) return { error: 'Password must be at least 6 characters' };
    const { error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { name: trimmed, initials: makeInitials(trimmed), color: colorFromString(trimmed) } },
    });
    if (error) return { error: error.message };
    return {};
  }, []);

  const signOut = useCallback(async () => {
    audit({ action: 'sign_out', entity: 'auth' });
    const supabase = getSupabase();
    await supabase.auth.signOut();
    if (typeof window !== 'undefined') localStorage.removeItem('sp.activeCenterId');
    setState({ loading: false, user: null, active: null, centers: [] });
  }, []);

  const switchCenter = useCallback(async (centerId: string) => {
    setState((s) => {
      const next = s.centers.find((m) => m.center.id === centerId);
      if (!next) return s;
      if (typeof window !== 'undefined') localStorage.setItem('sp.activeCenterId', centerId);
      return { ...s, active: next };
    });
  }, []);

  const refresh = useCallback(async () => {
    if (!state.user) return;
    await reload(state.user.id, state.user.email);
  }, [state.user, reload]);

  const value = useMemo<AuthCtx>(
    () => ({
      ...state,
      signIn,
      signUp,
      signOut,
      switchCenter,
      refresh,
      can: (p) => can(state.active?.roles ?? [], p),
    }),
    [state, signIn, signUp, signOut, switchCenter, refresh],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

export function useActiveStaff() {
  const { active } = useAuth();
  return active;
}

export function useCenterId(): string | null {
  const { active } = useAuth();
  return active?.center.id ?? null;
}

export function usePermissions(): Set<Permission> {
  const { active } = useAuth();
  return rolesToPermissions(active?.roles ?? []);
}
