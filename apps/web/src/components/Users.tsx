// Aprobación de solicitudes de acceso, perfiles y vínculo usuario ↔ expediente.
// Los triggers de 0001/0002 hacen cumplir: solo el director cambia perfiles; nadie se cambia a sí mismo.
import { useCallback, useEffect, useState } from 'react';
import { supabase, errorText } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useCompany } from '../lib/company';
import { ROLE_LABEL, type AppUser, type Employee, type UserRole, type UserStatus } from '../lib/types';
import { Alert, Badge, Empty, PageHeader, Spinner, fmtDate } from './ui';

const STATUS: Record<UserStatus, [string, 'amber' | 'green' | 'red']> = {
  pending: ['Pendiente', 'amber'], active: ['Activo', 'green'], suspended: ['Suspendido', 'red'],
};

export default function Users() {
  const { user: me, can } = useAuth();
  const { companyName } = useCompany();
  const [users, setUsers] = useState<AppUser[] | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const isDirector = me?.role === 'director';
  const canEdit = can('users', 'edit');

  const load = useCallback(async () => {
    const [u, e] = await Promise.all([
      supabase.from('app_users').select('*').order('created_at', { ascending: false }),
      supabase.from('employees').select('*').order('full_name'),
    ]);
    if (u.error) setErr(errorText(u.error));
    setUsers((u.data as AppUser[]) ?? []);
    setEmployees((e.data as Employee[]) ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const run = async (p: PromiseLike<{ error: unknown }>) => {
    setErr(null);
    const { error } = await p;
    if (error) setErr(errorText(error)); else load();
  };
  const setStatus = (u: AppUser, status: UserStatus) => run(supabase.from('app_users').update({ status }).eq('id', u.id));
  const setRole = (u: AppUser, role: UserRole) => run(supabase.from('app_users').update({ role }).eq('id', u.id));
  const link = (u: AppUser, employeeId: string) => run(supabase.from('employees').update({ user_id: u.id }).eq('id', employeeId));

  if (users === null) return <Spinner />;
  const pending = users.filter(u => u.status === 'pending').length;

  return (
    <>
      <PageHeader title="Usuarios" subtitle={pending ? `${pending} solicitud(es) pendiente(s)` : 'Sin solicitudes pendientes'} />
      {err && <div className="mb-4"><Alert>{err}</Alert></div>}
      {users.length === 0 ? <Empty>Sin usuarios visibles.</Empty> : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full">
            <thead><tr><th className="th">Usuario</th><th className="th">Perfil</th><th className="th">Estado</th><th className="th">Expediente</th><th className="th">Alta</th><th className="th" /></tr></thead>
            <tbody>{[...users].sort((a, b) => (a.status === 'pending' ? -1 : 0) - (b.status === 'pending' ? -1 : 0)).map(u => {
              const self = u.id === me?.id;
              const linked = employees.find(e => e.user_id === u.id);
              return (
                <tr key={u.id}>
                  <td className="td"><div className="font-medium text-slate-900">{u.full_name || '—'}{self && ' (tú)'}</div><div className="text-xs text-slate-500">{u.email}</div></td>
                  <td className="td">
                    {isDirector && !self ? (
                      <select className="input py-1" value={u.role} onChange={e => setRole(u, e.target.value as UserRole)}>
                        {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                    ) : ROLE_LABEL[u.role]}
                  </td>
                  <td className="td"><Badge tone={STATUS[u.status][1]}>{STATUS[u.status][0]}</Badge></td>
                  <td className="td">
                    {linked ? <span>{linked.full_name} <span className="text-xs text-slate-400">· {companyName(linked.company_id)}</span></span>
                      : (canEdit || isDirector) && !self ? (
                        <select className="input py-1" value="" onChange={e => e.target.value && link(u, e.target.value)}>
                          <option value="">Vincular con…</option>
                          {employees.filter(e => !e.user_id && e.state !== 'baja').map(e => <option key={e.id} value={e.id}>{e.full_name} · {companyName(e.company_id)}</option>)}
                        </select>
                      ) : '—'}
                  </td>
                  <td className="td whitespace-nowrap">{fmtDate(u.created_at)}</td>
                  <td className="td whitespace-nowrap text-right">
                    {(canEdit || isDirector) && !self && <>
                      {u.status !== 'active' && <button className="text-sm text-emerald-700 hover:underline" onClick={() => setStatus(u, 'active')}>Aprobar</button>}
                      {u.status === 'active' && <button className="text-sm text-red-600 hover:underline" onClick={() => setStatus(u, 'suspended')}>Suspender</button>}
                    </>}
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">Los permisos individuales (módulo × acción × alcance) se otorgan por ahora desde el SQL Editor; RR.HH. nunca puede recibir permisos económicos.</p>
    </>
  );
}
