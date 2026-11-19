import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** true cuando falta .env.local: la app muestra instrucciones en vez de fallar. */
export const supabaseConfigured = Boolean(url && anonKey);

// Solo la anon key (pública). La seguridad real la aplican las políticas RLS.
export const supabase = createClient(url || 'http://localhost:54321', anonKey || 'missing-anon-key', {
  auth: { persistSession: true, autoRefreshToken: true },
});

/** Mensaje legible para errores de PostgREST / triggers (los triggers ya hablan español). */
export function errorText(e: unknown): string {
  if (!e) return 'Error desconocido';
  if (typeof e === 'string') return e;
  const m = (e as { message?: string }).message ?? String(e);
  if (/row-level security/i.test(m)) return 'No tienes permiso para realizar esta acción.';
  if (/duplicate key/i.test(m)) return 'Ya existe un registro con esos datos.';
  return m;
}
