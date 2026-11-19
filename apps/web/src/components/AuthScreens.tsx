import { useState, type FormEvent } from 'react';
import { useAuth } from '../lib/auth';
import { Alert, Field } from './ui';

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-indigo-50 to-slate-100 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 text-lg font-bold text-white">E</div>
          <h1 className="text-xl font-semibold text-slate-900">ESGILA</h1>
          <p className="text-sm text-slate-500">Sistema administrativo</p>
        </div>
        <div className="card">{children}</div>
      </div>
    </div>
  );
}

export function LoginScreen() {
  const { signIn, signUp, resetPassword } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null); setOk(null); setBusy(true);
    if (mode === 'login') setErr(await signIn(email.trim(), password));
    else if (mode === 'signup') {
      if (password.length < 8) { setErr('La contraseña debe tener al menos 8 caracteres.'); setBusy(false); return; }
      const r = await signUp(email.trim(), password, name.trim());
      if (r) setErr(r); else setOk('Solicitud enviada. Revisa tu correo para confirmarlo; un administrador debe aprobar tu acceso.');
    } else {
      const r = await resetPassword(email.trim());
      if (r) setErr(r); else setOk('Te enviamos un correo para restablecer tu contraseña.');
    }
    setBusy(false);
  }

  return (
    <Frame>
      <h2 className="mb-4 font-semibold text-slate-900">
        {mode === 'login' ? 'Iniciar sesión' : mode === 'signup' ? 'Solicitar acceso' : 'Recuperar contraseña'}
      </h2>
      <form onSubmit={submit} className="space-y-3">
        {mode === 'signup' && (
          <Field label="Nombre completo"><input className="input" required value={name} onChange={e => setName(e.target.value)} /></Field>
        )}
        <Field label="Correo"><input className="input" type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></Field>
        {mode !== 'reset' && (
          <Field label="Contraseña">
            <input className="input" type="password" required autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password} onChange={e => setPassword(e.target.value)} />
          </Field>
        )}
        {err && <Alert>{err}</Alert>}
        {ok && <Alert kind="ok">{ok}</Alert>}
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? 'Un momento…' : mode === 'login' ? 'Entrar' : mode === 'signup' ? 'Enviar solicitud' : 'Enviar correo'}
        </button>
      </form>
      <div className="mt-4 flex justify-between text-xs">
        {mode !== 'login'
          ? <button className="text-indigo-600 hover:underline" onClick={() => setMode('login')}>Ya tengo cuenta</button>
          : <button className="text-indigo-600 hover:underline" onClick={() => setMode('signup')}>Solicitar acceso</button>}
        {mode === 'login' && <button className="text-slate-500 hover:underline" onClick={() => setMode('reset')}>Olvidé mi contraseña</button>}
      </div>
    </Frame>
  );
}

export function PendingScreen() {
  const { user, signOut, refresh } = useAuth();
  const suspended = user?.status === 'suspended';
  return (
    <Frame>
      <h2 className="mb-2 font-semibold text-slate-900">{suspended ? 'Acceso suspendido' : 'Solicitud pendiente'}</h2>
      <p className="mb-4 text-sm text-slate-600">
        {suspended
          ? 'Tu cuenta está suspendida. Comunícate con la administración.'
          : `Hola${user?.full_name ? `, ${user.full_name}` : ''}. Tu acceso está en revisión; un administrador debe aprobarlo.`}
      </p>
      <div className="flex gap-2">
        {!suspended && <button className="btn-ghost flex-1" onClick={refresh}>Volver a revisar</button>}
        <button className="btn-ghost flex-1" onClick={signOut}>Cerrar sesión</button>
      </div>
    </Frame>
  );
}

export function MissingConfigScreen() {
  return (
    <Frame>
      <h2 className="mb-2 font-semibold text-slate-900">Falta configurar Supabase</h2>
      <p className="text-sm text-slate-600">
        Copia <code className="rounded bg-slate-100 px-1">apps/web/.env.example</code> como{' '}
        <code className="rounded bg-slate-100 px-1">.env.local</code>, llena la URL y la anon key de tu proyecto y reinicia{' '}
        <code className="rounded bg-slate-100 px-1">npm run dev</code>.
      </p>
    </Frame>
  );
}
