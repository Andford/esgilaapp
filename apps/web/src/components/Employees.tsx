// Etapa 4: expedientes de empleados. La tabla `employees` NO tiene datos salariales;
// el pago por hora vive en employee_compensation_history (append-only, permiso 'salary').
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { supabase, errorText } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { useCompany } from '../lib/company';
import { centsFromDb, centsToDb, formatMXN, parsePesos } from '../lib/money';
import { STATE_LABEL, type CompensationRow, type Employee, type EmployeeState, type StateHistoryRow } from '../lib/types';
import { Alert, Badge, Empty, Field, Modal, PageHeader, Spinner, fmtDate, todayISO } from './ui';

const STATE_TONE: Record<EmployeeState, 'green' | 'amber' | 'red'> = { activo: 'green', suspendido: 'amber', baja: 'red' };
const CURP_RE = /^[A-Z][AEIOUX][A-Z]{2}\d{6}[HM][A-Z]{5}[A-Z\d]\d$/;
const RFC_RE = /^[A-ZÑ&]{3,4}\d{6}[A-Z\d]{3}$/;

type Draft = Omit<Employee, 'id' | 'created_at' | 'user_id'>;

const emptyDraft = (company_id: string): Draft => ({
  company_id, full_name: '', birth_date: null, curp: null, rfc: null, phone: null, email: null, address: null,
  hire_date: todayISO(), department_id: '', group_id: null, job_title: null, contract_type: null,
  state: 'activo', is_head_coach: false,
});

export default function Employees() {
  const { can, canAny } = useAuth();
  const { selected, companies, companyName, deptName, groupName, departments } = useCompany();
  const [rows, setRows] = useState<Employee[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [state, setState] = useState<'' | EmployeeState>('activo');
  const [dept, setDept] = useState('');
  const [editing, setEditing] = useState<Employee | 'new' | null>(null);
  const [viewing, setViewing] = useState<Employee | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    let query = supabase.from('employees').select('*').order('full_name');
    if (selected) query = query.eq('company_id', selected);
    const { data, error } = await query;
    if (error) { setErr(errorText(error)); setRows([]); } else setRows(data as Employee[]);
  }, [selected]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setDept(''); }, [selected]);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (rows ?? []).filter(e =>
      (!state || e.state === state) && (!dept || e.department_id === dept) &&
      (!term || e.full_name.toLowerCase().includes(term) || (e.job_title ?? '').toLowerCase().includes(term) ||
        (e.curp ?? '').toLowerCase().includes(term)));
  }, [rows, q, state, dept]);

  const deptOptions = departments.filter(d => !selected || d.company_id === selected);
  const canCreate = canAny('employees', 'create');

  return (
    <>
      <PageHeader title="Empleados"
        subtitle={selected ? companyName(selected) : 'Todas las empresas visibles para ti'}
        actions={canCreate && <button className="btn-primary" onClick={() => setEditing('new')} disabled={!companies.length}>+ Nuevo empleado</button>} />

      <div className="card mb-4 grid gap-3 sm:grid-cols-4">
        <input className="input sm:col-span-2" placeholder="Buscar por nombre, puesto o CURP…" value={q} onChange={e => setQ(e.target.value)} />
        <select className="input" value={state} onChange={e => setState(e.target.value as '' | EmployeeState)}>
          <option value="">Todos los estados</option>
          {Object.entries(STATE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="input" value={dept} onChange={e => setDept(e.target.value)}>
          <option value="">Todos los departamentos</option>
          {deptOptions.map(d => <option key={d.id} value={d.id}>{d.name}{selected ? '' : ` · ${companyName(d.company_id)}`}</option>)}
        </select>
      </div>

      {err && <div className="mb-4"><Alert>{err}</Alert></div>}
      {rows === null ? <Spinner /> : filtered.length === 0 ? <Empty>No hay empleados con estos filtros.</Empty> : (
        <div className="card overflow-x-auto p-0">
          <table className="w-full">
            <thead><tr>
              <th className="th">Nombre</th>{!selected && <th className="th">Empresa</th>}
              <th className="th">Departamento / grupo</th><th className="th">Puesto</th><th className="th">Ingreso</th><th className="th">Estado</th><th className="th" />
            </tr></thead>
            <tbody>
              {filtered.map(e => (
                <tr key={e.id} className="hover:bg-slate-50">
                  <td className="td font-medium text-slate-900">
                    {e.full_name} {e.is_head_coach && <Badge tone="indigo">Head Coach</Badge>}
                  </td>
                  {!selected && <td className="td">{companyName(e.company_id)}</td>}
                  <td className="td">{deptName(e.department_id)}{e.group_id && <span className="text-slate-400"> / {groupName(e.group_id)}</span>}</td>
                  <td className="td">{e.job_title ?? '—'}</td>
                  <td className="td">{fmtDate(e.hire_date)}</td>
                  <td className="td"><Badge tone={STATE_TONE[e.state]}>{STATE_LABEL[e.state]}</Badge></td>
                  <td className="td whitespace-nowrap text-right">
                    <button className="text-sm text-indigo-600 hover:underline" onClick={() => setViewing(e)}>Ver</button>
                    {can('employees', 'edit', { company: e.company_id, dept: e.department_id, group: e.group_id, employee: e.id }) &&
                      <button className="ml-3 text-sm text-indigo-600 hover:underline" onClick={() => setEditing(e)}>Editar</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">{filtered.length} de {rows.length} empleados</div>
        </div>
      )}

      {editing && <EmployeeForm employee={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      {viewing && <EmployeeDetail employee={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

// ---------- Alta / edición ----------
function EmployeeForm({ employee, onClose, onSaved }: { employee: Employee | null; onClose: () => void; onSaved: () => void }) {
  const { can } = useAuth();
  const { companies, departments, groups, selected } = useCompany();
  const initialCompany = employee?.company_id ?? (selected || companies.find(c => c.is_active)?.id || '');
  const [d, setD] = useState<Draft>(() => employee ? { ...employee } : emptyDraft(initialCompany));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD(p => ({ ...p, [k]: v }));
  const txt = (v: string) => (v.trim() === '' ? null : v.trim());

  const deptList = departments.filter(x => x.company_id === d.company_id && (x.is_active || x.id === d.department_id));
  const groupList = groups.filter(x => x.department_id === d.department_id && (x.is_active || x.id === d.group_id));

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null);
    if (!d.full_name.trim()) return setErr('El nombre es obligatorio.');
    if (!d.department_id) return setErr('Selecciona un departamento.');
    const curp = d.curp?.toUpperCase() ?? null; const rfc = d.rfc?.toUpperCase() ?? null;
    if (curp && !CURP_RE.test(curp)) return setErr('La CURP no tiene un formato válido (18 caracteres).');
    if (rfc && !RFC_RE.test(rfc)) return setErr('El RFC no tiene un formato válido.');
    if (!can('employees', employee ? 'edit' : 'create', { company: d.company_id, dept: d.department_id, group: d.group_id, employee: employee?.id ?? null }))
      return setErr('No tienes permiso para guardar empleados en este departamento/grupo.');

    const payload = {
      full_name: d.full_name.trim(), birth_date: d.birth_date || null, curp, rfc,
      phone: d.phone, email: d.email, address: d.address, hire_date: d.hire_date || null,
      department_id: d.department_id, group_id: d.group_id || null, job_title: d.job_title,
      contract_type: d.contract_type, state: d.state, is_head_coach: d.is_head_coach,
    };
    setBusy(true);
    const { error } = employee
      ? await supabase.from('employees').update(payload).eq('id', employee.id)
      : await supabase.from('employees').insert({ ...payload, company_id: d.company_id });
    setBusy(false);
    if (error) setErr(errorText(error)); else onSaved();
  }

  return (
    <Modal title={employee ? `Editar: ${employee.full_name}` : 'Nuevo empleado'} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-5">
        <section className="grid gap-3 sm:grid-cols-3">
          <Field label="Empresa">
            <select className="input" value={d.company_id} disabled={!!employee}
              onChange={e => setD(p => ({ ...p, company_id: e.target.value, department_id: '', group_id: null }))}>
              {companies.filter(c => c.is_active || c.id === d.company_id).map(c => <option key={c.id} value={c.id}>{c.trade_name}</option>)}
            </select>
          </Field>
          <Field label="Departamento">
            <select className="input" required value={d.department_id} onChange={e => setD(p => ({ ...p, department_id: e.target.value, group_id: null }))}>
              <option value="">Selecciona…</option>
              {deptList.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
          <Field label="Grupo (opcional)">
            <select className="input" value={d.group_id ?? ''} onChange={e => set('group_id', e.target.value || null)} disabled={!groupList.length}>
              <option value="">Sin grupo</option>
              {groupList.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
        </section>

        <section className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2"><Field label="Nombre completo"><input className="input" required value={d.full_name} onChange={e => set('full_name', e.target.value)} /></Field></div>
          <Field label="Puesto"><input className="input" value={d.job_title ?? ''} onChange={e => set('job_title', txt(e.target.value))} /></Field>
          <Field label="Tipo de contrato"><input className="input" placeholder="Indeterminado, por obra…" value={d.contract_type ?? ''} onChange={e => set('contract_type', txt(e.target.value))} /></Field>
          <Field label="Fecha de ingreso"><input className="input" type="date" value={d.hire_date ?? ''} onChange={e => set('hire_date', e.target.value || null)} /></Field>
          <Field label="Estado">
            <select className="input" value={d.state} onChange={e => set('state', e.target.value as EmployeeState)}>
              {Object.entries(STATE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </section>

        <section className="grid gap-3 sm:grid-cols-3">
          <Field label="CURP"><input className="input uppercase" maxLength={18} value={d.curp ?? ''} onChange={e => set('curp', txt(e.target.value))} /></Field>
          <Field label="RFC"><input className="input uppercase" maxLength={13} value={d.rfc ?? ''} onChange={e => set('rfc', txt(e.target.value))} /></Field>
          <Field label="Fecha de nacimiento"><input className="input" type="date" value={d.birth_date ?? ''} onChange={e => set('birth_date', e.target.value || null)} /></Field>
          <Field label="Teléfono"><input className="input" type="tel" value={d.phone ?? ''} onChange={e => set('phone', txt(e.target.value))} /></Field>
          <Field label="Correo"><input className="input" type="email" value={d.email ?? ''} onChange={e => set('email', txt(e.target.value))} /></Field>
          <Field label="Domicilio"><input className="input" value={d.address ?? ''} onChange={e => set('address', txt(e.target.value))} /></Field>
        </section>

        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={d.is_head_coach} onChange={e => set('is_head_coach', e.target.checked)} /> Es Head Coach
        </label>

        <p className="text-xs text-slate-400">El pago por hora no se captura aquí: se registra en el historial salarial del expediente (requiere permiso de salarios).</p>
        {err && <Alert>{err}</Alert>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn-primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------- Expediente ----------
export function EmployeeDetail({ employee: e, onClose }: { employee: Employee; onClose: () => void }) {
  const { can } = useAuth();
  const { companyName, deptName, groupName } = useCompany();
  const [history, setHistory] = useState<StateHistoryRow[]>([]);
  const scope = { company: e.company_id, dept: e.department_id, group: e.group_id, employee: e.id };

  useEffect(() => {
    supabase.from('employee_state_history').select('*').eq('employee_id', e.id).order('changed_at', { ascending: false })
      .then(({ data }) => setHistory((data as StateHistoryRow[]) ?? []));
  }, [e.id]);

  const row = (k: string, v: React.ReactNode) => (
    <div><dt className="text-xs text-slate-500">{k}</dt><dd className="text-sm text-slate-900">{v || '—'}</dd></div>
  );

  return (
    <Modal title={e.full_name} onClose={onClose} wide>
      <dl className="grid gap-4 sm:grid-cols-3">
        {row('Empresa', companyName(e.company_id))}
        {row('Departamento', deptName(e.department_id))}
        {row('Grupo', e.group_id ? groupName(e.group_id) : null)}
        {row('Puesto', e.job_title)}
        {row('Contrato', e.contract_type)}
        {row('Estado', <Badge tone={STATE_TONE[e.state]}>{STATE_LABEL[e.state]}</Badge>)}
        {row('Ingreso', fmtDate(e.hire_date))}
        {row('Nacimiento', e.birth_date ? fmtDate(e.birth_date) : null)}
        {row('Head Coach', e.is_head_coach ? 'Sí' : 'No')}
        {row('CURP', e.curp)}
        {row('RFC', e.rfc)}
        {row('Teléfono', e.phone)}
        {row('Correo', e.email)}
        <div className="sm:col-span-2">{row('Domicilio', e.address)}</div>
      </dl>

      {history.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-2 text-sm font-semibold text-slate-800">Historial de estado</h3>
          <ul className="space-y-1 text-sm text-slate-600">
            {history.map(h => (
              <li key={h.id}>{fmtDate(h.effective_on)} · {h.from_state ? `${STATE_LABEL[h.from_state]} → ` : 'Alta: '}{STATE_LABEL[h.to_state]}{h.reason ? ` (${h.reason})` : ''}</li>
            ))}
          </ul>
        </div>
      )}

      {can('salary', 'view', scope) && <SalaryPanel employee={e} canEdit={can('salary', 'edit', scope)} />}
    </Modal>
  );
}

function SalaryPanel({ employee, canEdit }: { employee: Employee; canEdit: boolean }) {
  const [rows, setRows] = useState<CompensationRow[] | null>(null);
  const [amount, setAmount] = useState('');
  const [from, setFrom] = useState(todayISO());
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('employee_compensation_history').select('*')
      .eq('employee_id', employee.id).order('effective_from', { ascending: false });
    if (error) setErr(errorText(error));
    setRows((data as CompensationRow[]) ?? []);
  }, [employee.id]);
  useEffect(() => { load(); }, [load]);

  const today = todayISO();
  const current = rows?.find(r => r.effective_from <= today);

  async function add(ev: FormEvent) {
    ev.preventDefault(); setErr(null);
    const cents = parsePesos(amount);
    if (cents === null) return setErr('Escribe un importe válido, p. ej. 85 o 85.50 (máximo 2 decimales).');
    if (rows?.some(r => r.effective_from === from)) return setErr('Ya hay una tarifa con esa fecha de vigencia; el historial no se edita.');
    setBusy(true);
    const { error } = await supabase.from('employee_compensation_history').insert({
      employee_id: employee.id, company_id: employee.company_id, hourly_rate_cents: centsToDb(cents), effective_from: from,
    });
    setBusy(false);
    if (error) setErr(errorText(error)); else { setAmount(''); load(); }
  }

  return (
    <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50/40 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-800">Pago por hora <span className="font-normal text-slate-500">(información salarial)</span></h3>
        <span className="text-sm">Vigente: <b>{current ? formatMXN(centsFromDb(current.hourly_rate_cents)!) : 'sin tarifa'}</b></span>
      </div>
      {rows === null ? <Spinner /> : rows.length === 0 ? <p className="text-sm text-slate-500">Sin historial salarial.</p> : (
        <table className="w-full">
          <thead><tr><th className="th">Vigente desde</th><th className="th text-right">Tarifa / hora</th><th className="th text-right">Anterior</th></tr></thead>
          <tbody>{rows.map(r => (
            <tr key={r.id}>
              <td className="td">{fmtDate(r.effective_from)}{r.effective_from > today && <Badge tone="indigo">futura</Badge>}</td>
              <td className="td text-right font-medium">{formatMXN(centsFromDb(r.hourly_rate_cents)!)}</td>
              <td className="td text-right text-slate-500">{r.previous_rate_cents !== null ? formatMXN(centsFromDb(r.previous_rate_cents)!) : '—'}</td>
            </tr>))}
          </tbody>
        </table>
      )}
      {canEdit && (
        <form onSubmit={add} className="mt-3 flex flex-wrap items-end gap-2">
          <Field label="Nueva tarifa por hora ($)"><input className="input w-36" inputMode="decimal" placeholder="85.00" value={amount} onChange={e => setAmount(e.target.value)} /></Field>
          <Field label="Vigente desde"><input className="input" type="date" required value={from} onChange={e => setFrom(e.target.value)} /></Field>
          <button className="btn-primary" disabled={busy}>Agregar al historial</button>
        </form>
      )}
      {err && <div className="mt-2"><Alert>{err}</Alert></div>}
    </div>
  );
}

// ---------- Vista del propio empleado ----------
export function MyRecord() {
  const { user } = useAuth();
  const [emp, setEmp] = useState<Employee | null | undefined>(undefined);
  useEffect(() => {
    if (!user) return;
    supabase.from('employees').select('*').eq('user_id', user.id).maybeSingle().then(({ data }) => setEmp((data as Employee) ?? null));
  }, [user]);
  if (emp === undefined) return <Spinner />;
  return (
    <>
      <PageHeader title="Mi expediente" />
      {emp === null ? <Empty>Tu usuario todavía no está vinculado a un expediente. Pide a la administración que lo vincule.</Empty>
        : <div className="card"><EmployeeInline employee={emp} /></div>}
    </>
  );
}

function EmployeeInline({ employee: e }: { employee: Employee }) {
  const { companyName, deptName, groupName } = useCompany();
  return (
    <dl className="grid gap-4 sm:grid-cols-3">
      {[['Nombre', e.full_name], ['Empresa', companyName(e.company_id)], ['Departamento', deptName(e.department_id)],
        ['Grupo', e.group_id ? groupName(e.group_id) : '—'], ['Puesto', e.job_title ?? '—'], ['Ingreso', fmtDate(e.hire_date)],
        ['Estado', STATE_LABEL[e.state]], ['Teléfono', e.phone ?? '—'], ['Correo', e.email ?? '—']].map(([k, v]) => (
        <div key={k}><dt className="text-xs text-slate-500">{k}</dt><dd className="text-sm text-slate-900">{v}</dd></div>
      ))}
    </dl>
  );
}
