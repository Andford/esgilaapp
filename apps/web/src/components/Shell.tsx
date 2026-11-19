import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useCompany } from '../lib/company';
import { ROLE_LABEL, type PermModule } from '../lib/types';

interface NavItem { to: string; label: string; icon: string; show: boolean }

export default function Shell() {
  const { user, canAny, signOut } = useAuth();
  const { companies, selected, setSelected } = useCompany();
  const [open, setOpen] = useState(false);
  const v = (m: PermModule) => canAny(m, 'view');

  const items: NavItem[] = [
    { to: '/', label: 'Inicio', icon: '⌂', show: true },
    { to: '/mi-expediente', label: 'Mi expediente', icon: '☺', show: user?.role === 'empleado' || !v('employees') },
    { to: '/empleados', label: 'Empleados', icon: '👥', show: v('employees') },
    { to: '/empresas', label: 'Empresas', icon: '🏢', show: v('companies') || user?.role === 'director' },
    { to: '/calendarios', label: 'Calendarios de pago', icon: '📅', show: v('pay_schedules') || canAny('pay_schedules', 'configure') },
    { to: '/usuarios', label: 'Usuarios', icon: '🔑', show: v('users') },
  ];
  const upcoming = ['Nómina', 'Efectivo', 'Reportes', 'Quejas', 'Anuncios'];

  const nav = (
    <nav className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-4 py-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 font-bold text-white">E</div>
        <div>
          <div className="font-semibold leading-tight text-slate-900">ESGILA</div>
          <div className="text-xs text-slate-500">Administración</div>
        </div>
      </div>
      <div className="px-3 pb-3">
        <label className="label px-1">Empresa</label>
        <select className="input" value={selected} onChange={e => setSelected(e.target.value)}>
          <option value="">Todas las empresas</option>
          {companies.map(c => <option key={c.id} value={c.id}>{c.trade_name}{c.is_active ? '' : ' (inactiva)'}</option>)}
        </select>
      </div>
      <div className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {items.filter(i => i.show).map(i => (
          <NavLink key={i.to} to={i.to} end={i.to === '/'} onClick={() => setOpen(false)}
            className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-indigo-50 font-medium text-indigo-700' : 'text-slate-600 hover:bg-slate-100'}`}>
            <span className="w-5 text-center">{i.icon}</span>{i.label}
          </NavLink>
        ))}
        <div className="px-3 pb-1 pt-5 text-xs font-semibold uppercase tracking-wide text-slate-400">Próximas etapas</div>
        {upcoming.map(u => <div key={u} className="px-3 py-1.5 text-sm text-slate-400">{u}</div>)}
      </div>
      <div className="border-t border-slate-200 p-3">
        <div className="truncate text-sm font-medium text-slate-800">{user?.full_name || user?.email}</div>
        <div className="mb-2 text-xs text-slate-500">{user ? ROLE_LABEL[user.role] : ''}</div>
        <button className="btn-ghost w-full" onClick={signOut}>Cerrar sesión</button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block lg:h-screen lg:sticky lg:top-0">{nav}</aside>
      {open && (
        <div className="fixed inset-0 z-30 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-slate-900/40" />
          <aside className="absolute inset-y-0 left-0 w-64 bg-white" onClick={e => e.stopPropagation()}>{nav}</aside>
        </div>
      )}
      <div className="flex-1">
        <header className="flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:hidden">
          <button className="btn-ghost px-2" onClick={() => setOpen(true)} aria-label="Menú">☰</button>
          <span className="font-semibold">ESGILA</span>
        </header>
        <main className="mx-auto max-w-7xl p-4 sm:p-6 lg:p-8"><Outlet /></main>
      </div>
    </div>
  );
}
