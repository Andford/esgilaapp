// Empresas, razones sociales, departamentos y grupos. Nada se borra: se desactiva.
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase, errorText } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { useCompany } from '../../lib/company';
import type { Company, Department, FiscalEntity, Group } from '../../lib/types';
import { Alert, Badge, Empty, Field, Modal, PageHeader } from '../../components/ui';

export default function Companies() {
  const { can } = useAuth();
  const { companies, departments, groups, selected } = useCompany();
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = selected ? companies.filter(c => c.id === selected) : companies;
  const open = companies.find(c => c.id === openId) ?? null;

  return (
    <>
      <PageHeader title="Empresas" subtitle="Datos generales, razones sociales, departamentos y grupos"
        actions={can('companies', 'create') && <button className="btn-primary" onClick={() => setCreating(true)}>+ Nueva empresa</button>} />
      {list.length === 0 ? <Empty>No hay empresas visibles para tu usuario.</Empty> : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map(c => {
            const deps = departments.filter(d => d.company_id === c.id);
            return (
              <div key={c.id} className="card">
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">{c.trade_name}</h2>
                    {c.description && <p className="text-sm text-slate-500">{c.description}</p>}
                  </div>
                  {c.is_active ? <Badge tone="green">Activa</Badge> : <Badge>Inactiva</Badge>}
                </div>
                <div className="mb-4 space-y-1 text-sm text-slate-600">
                  {deps.map(d => (
                    <div key={d.id}>
                      <span className={`font-medium ${d.is_active ? '' : 'line-through opacity-60'}`}>{d.name}</span>
                      <span className="text-slate-400"> · {groups.filter(g => g.department_id === d.id && g.is_active).map(g => g.name).join(', ') || 'sin grupos'}</span>
                    </div>
                  ))}
                  {deps.length === 0 && <span className="text-slate-400">Sin departamentos</span>}
                </div>
                <div className="flex gap-2">
                  <button className="btn-ghost" onClick={() => setOpenId(c.id)}>Administrar</button>
                  <Link className="btn-ghost" to={`/calendarios?empresa=${c.id}`}>Calendarios de pago</Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {creating && <CompanyForm onClose={() => setCreating(false)} />}
      {open && <CompanyAdmin company={open} onClose={() => setOpenId(null)} />}
    </>
  );
}

function CompanyForm({ company, onClose }: { company?: Company; onClose: () => void }) {
  const { reload } = useCompany();
  const [name, setName] = useState(company?.trade_name ?? '');
  const [desc, setDesc] = useState(company?.description ?? '');
  const [addr, setAddr] = useState(company?.address ?? '');
  const [phone, setPhone] = useState(company?.contact?.phone ?? '');
  const [email, setEmail] = useState(company?.contact?.email ?? '');
  const [active, setActive] = useState(company?.is_active ?? true);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null);
    if (!name.trim()) return setErr('El nombre comercial es obligatorio.');
    const payload = {
      trade_name: name.trim(), description: desc.trim() || null, address: addr.trim() || null,
      contact: { ...(company?.contact ?? {}), phone: phone.trim(), email: email.trim() }, is_active: active,
    };
    setBusy(true);
    const { error } = company
      ? await supabase.from('companies').update(payload).eq('id', company.id)
      : await supabase.from('companies').insert(payload);
    setBusy(false);
    if (error) return setErr(errorText(error));
    await reload(); onClose();
  }

  const body = (
    <form onSubmit={submit} className="space-y-3">
      <Field label="Nombre comercial" hint="Se puede cambiar sin perder historial (la identidad es el id interno).">
        <input className="input" required value={name} onChange={e => setName(e.target.value)} />
      </Field>
      <Field label="Descripción"><input className="input" value={desc} onChange={e => setDesc(e.target.value)} /></Field>
      <Field label="Domicilio"><input className="input" value={addr} onChange={e => setAddr(e.target.value)} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Teléfono"><input className="input" value={phone} onChange={e => setPhone(e.target.value)} /></Field>
        <Field label="Correo"><input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} /></Field>
      </div>
      {company && (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} /> Empresa activa</label>
      )}
      {err && <Alert>{err}</Alert>}
      <div className="flex justify-end gap-2">
        {!company && <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>}
        <button className="btn-primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
      </div>
    </form>
  );
  return company ? body : <Modal title="Nueva empresa" onClose={onClose}>{body}</Modal>;
}

function CompanyAdmin({ company, onClose }: { company: Company; onClose: () => void }) {
  const { can } = useAuth();
  const [tab, setTab] = useState<'general' | 'fiscal' | 'estructura'>('estructura');
  const tabs = [
    ['estructura', 'Departamentos y grupos'],
    ...(can('companies', 'view', { company: company.id }) ? [['fiscal', 'Razones sociales']] : []),
    ...(can('companies', 'edit', { company: company.id }) ? [['general', 'Datos generales']] : []),
  ] as [typeof tab, string][];
  return (
    <Modal title={company.trade_name} onClose={onClose} wide>
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {tabs.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === k ? 'border-indigo-600 font-medium text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
        ))}
      </div>
      {tab === 'general' && <CompanyForm company={company} onClose={onClose} />}
      {tab === 'fiscal' && <FiscalEntities company={company} />}
      {tab === 'estructura' && <Structure company={company} />}
    </Modal>
  );
}

function FiscalEntities({ company }: { company: Company }) {
  const { can } = useAuth();
  const canEdit = can('companies', 'edit', { company: company.id });
  const [rows, setRows] = useState<FiscalEntity[]>([]);
  const [legal, setLegal] = useState('');
  const [rfc, setRfc] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const load = async () => {
    const { data, error } = await supabase.from('company_fiscal_entities').select('*').eq('company_id', company.id).order('legal_name');
    if (error) setErr(errorText(error)); else setRows(data as FiscalEntity[]);
  };
  useEffect(() => { load(); }, [company.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function add(e: FormEvent) {
    e.preventDefault(); setErr(null);
    const r = rfc.trim().toUpperCase();
    if (r && !/^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/.test(r)) return setErr('RFC con formato inválido.');
    const { error } = await supabase.from('company_fiscal_entities').insert({ company_id: company.id, legal_name: legal.trim(), rfc: r || null });
    if (error) setErr(errorText(error)); else { setLegal(''); setRfc(''); load(); }
  }
  async function toggle(f: FiscalEntity) {
    const { error } = await supabase.from('company_fiscal_entities').update({ is_active: !f.is_active }).eq('id', f.id);
    if (error) setErr(errorText(error)); else load();
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">Una empresa puede tener varias razones sociales; no se asume identidad fiscal común.</p>
      {rows.length === 0 ? <Empty>Sin razones sociales registradas.</Empty> : (
        <table className="w-full"><thead><tr><th className="th">Razón social</th><th className="th">RFC</th><th className="th">Estado</th><th className="th" /></tr></thead>
          <tbody>{rows.map(f => (
            <tr key={f.id}><td className="td">{f.legal_name}</td><td className="td font-mono">{f.rfc ?? '—'}</td>
              <td className="td">{f.is_active ? <Badge tone="green">Activa</Badge> : <Badge>Inactiva</Badge>}</td>
              <td className="td text-right">{canEdit && <button className="text-sm text-indigo-600 hover:underline" onClick={() => toggle(f)}>{f.is_active ? 'Desactivar' : 'Activar'}</button>}</td></tr>
          ))}</tbody></table>
      )}
      {canEdit && (
        <form onSubmit={add} className="flex flex-wrap items-end gap-2">
          <div className="min-w-60 flex-1"><Field label="Razón social"><input className="input" required value={legal} onChange={e => setLegal(e.target.value)} /></Field></div>
          <Field label="RFC"><input className="input w-44 uppercase" maxLength={13} value={rfc} onChange={e => setRfc(e.target.value)} /></Field>
          <button className="btn-primary">Agregar</button>
        </form>
      )}
      {err && <Alert>{err}</Alert>}
    </div>
  );
}

function Structure({ company }: { company: Company }) {
  const { can } = useAuth();
  const { departments, groups, reload } = useCompany();
  const canDept = can('companies', 'configure', { company: company.id });
  const deps = departments.filter(d => d.company_id === company.id);
  const [newDept, setNewDept] = useState('');
  const [newGroup, setNewGroup] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);

  const run = async (p: PromiseLike<{ error: unknown }>) => {
    setErr(null);
    const { error } = await p;
    if (error) setErr(errorText(error)); else await reload();
    return !error;
  };

  const rename = async (table: 'departments' | 'groups', row: Department | Group) => {
    const name = window.prompt('Nuevo nombre', row.name)?.trim();
    if (name && name !== row.name) await run(supabase.from(table).update({ name }).eq('id', row.id));
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">Departamentos con el mismo nombre en otra empresa son independientes. Desactivar no borra el historial.</p>
      {deps.length === 0 && <Empty>Sin departamentos.</Empty>}
      {deps.map(d => {
        const canGrp = can('companies', 'configure', { company: company.id, dept: d.id });
        const gs = groups.filter(g => g.department_id === d.id);
        return (
          <div key={d.id} className="rounded-xl border border-slate-200 p-4">
            <div className="mb-2 flex items-center justify-between">
              <div className="font-medium text-slate-900">{d.name} {!d.is_active && <Badge>Inactivo</Badge>}</div>
              {canDept && <div className="flex gap-3 text-sm">
                <button className="text-indigo-600 hover:underline" onClick={() => rename('departments', d)}>Renombrar</button>
                <button className="text-indigo-600 hover:underline" onClick={() => run(supabase.from('departments').update({ is_active: !d.is_active }).eq('id', d.id))}>{d.is_active ? 'Desactivar' : 'Activar'}</button>
              </div>}
            </div>
            <div className="flex flex-wrap gap-2">
              {gs.map(g => (
                <span key={g.id} className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm ${g.is_active ? 'border-slate-200' : 'border-dashed border-slate-300 text-slate-400'}`}>
                  {g.name}
                  {canGrp && <>
                    <button title="Renombrar" className="text-slate-400 hover:text-indigo-600" onClick={() => rename('groups', g)}>✎</button>
                    <button title={g.is_active ? 'Desactivar' : 'Activar'} className="text-slate-400 hover:text-indigo-600"
                      onClick={() => run(supabase.from('groups').update({ is_active: !g.is_active }).eq('id', g.id))}>{g.is_active ? '⏸' : '▶'}</button>
                  </>}
                </span>
              ))}
              {gs.length === 0 && <span className="text-sm text-slate-400">Sin grupos</span>}
            </div>
            {canGrp && d.is_active && (
              <form className="mt-3 flex gap-2" onSubmit={async e => {
                e.preventDefault();
                const name = (newGroup[d.id] ?? '').trim(); if (!name) return;
                if (await run(supabase.from('groups').insert({ company_id: company.id, department_id: d.id, name })))
                  setNewGroup(p => ({ ...p, [d.id]: '' }));
              }}>
                <input className="input max-w-xs" placeholder="Nuevo grupo" value={newGroup[d.id] ?? ''} onChange={e => setNewGroup(p => ({ ...p, [d.id]: e.target.value }))} />
                <button className="btn-ghost">Agregar grupo</button>
              </form>
            )}
          </div>
        );
      })}
      {canDept && (
        <form className="flex gap-2" onSubmit={async e => {
          e.preventDefault(); const name = newDept.trim(); if (!name) return;
          if (await run(supabase.from('departments').insert({ company_id: company.id, name }))) setNewDept('');
        }}>
          <input className="input max-w-xs" placeholder="Nuevo departamento" value={newDept} onChange={e => setNewDept(e.target.value)} />
          <button className="btn-primary">Agregar departamento</button>
        </form>
      )}
      {err && <Alert>{err}</Alert>}
    </div>
  );
}
