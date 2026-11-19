import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useCompany } from '../lib/company';
import { ROLE_LABEL } from '../lib/types';
import { PageHeader } from './ui';

export default function Dashboard() {
  const { user, canAny } = useAuth();
  const { companies, departments, selected, companyName } = useCompany();
  const [stats, setStats] = useState<{ active: number; total: number; pending: number } | null>(null);

  useEffect(() => {
    if (!canAny('employees', 'view')) return;
    (async () => {
      const q = (state?: string) => {
        let r = supabase.from('employees').select('id', { count: 'exact', head: true });
        if (selected) r = r.eq('company_id', selected);
        if (state) r = r.eq('state', state);
        return r;
      };
      const [a, t] = await Promise.all([q('activo'), q()]);
      let pending = 0;
      if (canAny('users', 'view')) {
        const p = await supabase.from('app_users').select('id', { count: 'exact', head: true }).eq('status', 'pending');
        pending = p.count ?? 0;
      }
      setStats({ active: a.count ?? 0, total: t.count ?? 0, pending });
    })();
  }, [selected, canAny]);

  const card = (label: string, value: string | number, to?: string) => {
    const body = <><div className="text-sm text-slate-500">{label}</div><div className="mt-1 text-3xl font-semibold text-slate-900">{value}</div></>;
    return to ? <Link to={to} className="card block hover:border-indigo-300">{body}</Link> : <div className="card">{body}</div>;
  };

  return (
    <>
      <PageHeader title={`Hola${user?.full_name ? `, ${user.full_name.split(' ')[0]}` : ''}`}
        subtitle={`${user ? ROLE_LABEL[user.role] : ''} · ${selected ? companyName(selected) : 'Todas las empresas'}`} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {card('Empresas', selected ? 1 : companies.length, canAny('companies', 'view') ? '/empresas' : undefined)}
        {card('Departamentos', departments.filter(d => !selected || d.company_id === selected).length)}
        {stats && card('Empleados activos', `${stats.active} / ${stats.total}`, '/empleados')}
        {stats && canAny('users', 'view') && card('Solicitudes de acceso', stats.pending, '/usuarios')}
      </div>
    </>
  );
}
