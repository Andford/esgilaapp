// Sesión, perfil (app_users) y permisos del usuario actual.
// IMPORTANTE: `can()` solo decide qué se MUESTRA. Quien niega de verdad es la base de datos
// (RLS + app.has_perm). Esta función es un espejo para no ofrecer botones que fallarían.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, supabaseConfigured } from './supabase';
import type { AppUser, PermAction, PermissionGrant, PermModule } from './types';

const ECONOMIC: PermModule[] = ['salary', 'payroll', 'payroll_hours', 'reports_financial', 'cash'];

export interface Scope { company?: string | null; dept?: string | null; group?: string | null; employee?: string | null }

/** Espejo exacto de app.has_perm (0001). */
export function hasPerm(user: AppUser | null, grants: PermissionGrant[], module: PermModule, action: PermAction, scope: Scope = {}): boolean {
  if (!user || user.status !== 'active') return false;
  if (user.role === 'director') return true;
  if (user.role === 'rrhh' && ECONOMIC.includes(module)) return false;   // candado doble
  const match = (g: string | null, want: string | null | undefined) => g === null || g === (want ?? null);
  return grants.some(g => g.module === module && g.action === action &&
    match(g.company_id, scope.company) && match(g.department_id, scope.dept) &&
    match(g.group_id, scope.group) && match(g.employee_id, scope.employee));
}

/** ¿Tiene ese permiso en ALGÚN alcance? (para mostrar el módulo en el menú). */
export function hasPermAnywhere(user: AppUser | null, grants: PermissionGrant[], module: PermModule, action: PermAction): boolean {
  if (!user || user.status !== 'active') return false;
  if (user.role === 'director') return true;
  if (user.role === 'rrhh' && ECONOMIC.includes(module)) return false;
  return grants.some(g => g.module === module && g.action === action);
}

interface AuthState {
  loading: boolean;
  session: Session | null;
  user: AppUser | null;
  grants: PermissionGrant[];
  can: (module: PermModule, action: PermAction, scope?: Scope) => boolean;
  canAny: (module: PermModule, action: PermAction) => boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (email: string, password: string, fullName: string) => Promise<string | null>;
  resetPassword: (email: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<AppUser | null>(null);
  const [grants, setGrants] = useState<PermissionGrant[]>([]);

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) { setUser(null); setGrants([]); return; }
    const [{ data: u }, { data: g }] = await Promise.all([
      supabase.from('app_users').select('*').eq('id', s.user.id).maybeSingle(),
      supabase.from('permission_grants').select('*').eq('user_id', s.user.id),
    ]);
    setUser((u as AppUser) ?? null);
    setGrants((g as PermissionGrant[]) ?? []);
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) { setLoading(false); return; }
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      await loadProfile(data.session);
      if (alive) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, s) => {
      setSession(s);
      // Fuera del callback para no bloquear el cliente de auth.
      setTimeout(() => { loadProfile(s); }, 0);
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [loadProfile]);

  const value = useMemo<AuthState>(() => ({
    loading, session, user, grants,
    can: (m, a, scope) => hasPerm(user, grants, m, a, scope),
    canAny: (m, a) => hasPermAnywhere(user, grants, m, a),
    signIn: async (email, password) => {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      return error ? (/invalid login/i.test(error.message) ? 'Correo o contraseña incorrectos.' : error.message) : null;
    },
    signUp: async (email, password, fullName) => {
      // El trigger app.handle_new_auth_user crea el perfil como EMPLEADO / PENDIENTE.
      const { error } = await supabase.auth.signUp({ email, password, options: { data: { full_name: fullName } } });
      return error ? error.message : null;
    },
    resetPassword: async (email) => {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin });
      return error ? error.message : null;
    },
    signOut: async () => { await supabase.auth.signOut(); },
    refresh: async () => { await loadProfile(session); },
  }), [loading, session, user, grants, loadProfile]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth fuera de <AuthProvider>');
  return v;
}
