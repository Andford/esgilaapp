// Etapa 5: calendarios de pago. Tabla de solo-agregar: un cambio = una fila nueva con vigencia.
// La resolución por empleado usa el espejo @domain/pay-calendar de app.effective_schedule.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase, errorText } from '../../lib/supabase';
import { useAuth } from '../../lib/auth';
import { useCompany } from '../../lib/company';
import type { Employee, PayScheduleRow } from '../../lib/types';
import {
  WEEKDAYS_ES, describeSchedule, nextPeriods, resolveSchedule, validateSchedule,
  type PaySchedule, type PayFrequency, type ScheduleScope, type WeekendRule,
} from '@domain/pay-calendar.ts';
import { Alert, Badge, Empty, Field, Modal, PageHeader, Spinner, fmtDate, todayISO } from '../../components/ui';

export function toDomain(r: PayScheduleRow): PaySchedule {
  return {
    id: r.id, companyId: r.company_id, scope: r.scope, departmentId: r.department_id, groupId: r.group_id,
    employeeId: r.employee_id, frequency: r.frequency, weeklyWeekday: r.weekly_weekday, biweeklyDay1: r.biweekly_day_1,
    biweeklyDay2: r.biweekly_day_2, monthlyDay: r.monthly_day, weekendRule: r.weekend_rule,
    effectiveFrom: r.effective_from, effectiveTo: r.effective_to, reason: r.reason, createdAt: r.created_at,
  };
}

const SCOPE_LABEL: Record<ScheduleScope, string> = { empresa: 'Empresa', departamento: 'Departamento', grupo: 'Grupo', empleado: 'Empleado' };
const WEEKEND_LABEL: Record<WeekendRule, string> = { antes: 'Pagar el viernes anterior', despues: 'Pagar el lunes siguiente', ninguno: 'No mover la fecha' };

export default function PaySchedules() {
  const { can } = useAuth();
  const { companies, selected, deptName, groupName } = useCompany();
  const [params, setParams] = useSearchParams();
  const companyId = params.get('empresa') || selected || companies[0]?.id || '';
  const [rows, setRows] = useState<PayScheduleRow[] | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [empId, setEmpId] = useState('');
  const today = todayISO();

  const load = useCallback(async () => {
    if (!companyId) { setRows([]); return; }
    setErr(null); setRows(null);
    const [s, e] = await Promise.all([
      supabase.from('pay_schedules').select('*').eq('company_id', companyId).order('effective_from', { ascending: false }),
      supabase.from('employees').select('*').eq('company_id', companyId).neq('state', 'baja').order('full_name'),
    ]);
    if (s.error) setErr(errorText(s.error));
    setRows((s.data as PayScheduleRow[]) ?? []);
    setEmployees((e.data as Employee[]) ?? []);
  }, [companyId]);
  useEffect(() => { load(); }, [load]);

  const schedules = useMemo(() => (rows ?? []).map(toDomain), [rows]);
  const companyDefault = schedules.filter(s => s.scope === 'empresa' && s.effectiveFrom <= today && (!s.effectiveTo || s.effectiveTo >= today))
    .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1))[0];
  const empName = (id: string | null) => employees.find(e => e.id === id)?.full_name ?? 'Empleado';
  const target = (s: PaySchedule) =>
    s.scope === 'empresa' ? 'Toda la empresa' : s.scope === 'departamento' ? deptName(s.departmentId)
      : s.scope === 'grupo' ? `${groupName(s.groupId)}` : empName(s.employeeId);
  const status = (s: PaySchedule) =>
    s.effectiveFrom > today ? <Badge tone="indigo">Programado</Badge>
      : s.effectiveTo && s.effectiveTo < today ? <Badge>Vencido</Badge> : <Badge tone="green">Vigente</Badge>;

  const emp = employees.find(e => e.id === empId);
  const resolved = emp ? resolveSchedule({ id: emp.id, companyId: emp.company_id, departmentId: emp.department_id, groupId: emp.group_id }, schedules, today) : null;
  const canConfigure = !!companyId && can('pay_schedules', 'configure', { company: companyId });

  return (
    <>
      <PageHeader title="Calendarios de pago" subtitle="Prioridad: empleado › grupo › departamento › empresa"
        actions={canConfigure && <button className="btn-primary" onClick={() => setCreating(true)}>+ Nuevo calendario</button>} />

      <div className="card mb-4 flex flex-wrap items-end gap-3">
        <Field label="Empresa">
          <select className="input min-w-56" value={companyId} onChange={e => { setParams({ empresa: e.target.value }); setEmpId(''); }}>
            {companies.map(c => <option key={c.id} value={c.id}>{c.trade_name}</option>)}
          </select>
        </Field>
        <div className="text-sm text-slate-600">
          <div className="label">Calendario base de la empresa hoy</div>
          {companyDefault ? describeSchedule(companyDefault) : <span className="text-amber-700">Sin calendario de empresa vigente</span>}
        </div>
      </div>

      {err && <div className="mb-4"><Alert>{err}</Alert></div>}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {rows === null ? <Spinner /> : rows.length === 0 ? <Empty>Esta empresa aún no tiene calendarios.</Empty> : (
            <div className="card overflow-x-auto p-0">
              <table className="w-full">
                <thead><tr><th className="th">Aplica a</th><th className="th">Regla</th><th className="th">Vigencia</th><th className="th">Estado</th></tr></thead>
                <tbody>{schedules.map(s => (
                  <tr key={s.id} className="align-top">
                    <td className="td"><div className="text-xs text-slate-400">{SCOPE_LABEL[s.scope]}</div>{target(s)}</td>
                    <td className="td">{describeSchedule(s)}<div className="text-xs text-slate-400">Motivo: {s.reason}</div></td>
                    <td className="td whitespace-nowrap">{fmtDate(s.effectiveFrom)}<br /><span className="text-slate-400">{s.effectiveTo ? `al ${fmtDate(s.effectiveTo)}` : 'permanente'}</span></td>
                    <td className="td">{status(s)}</td>
                  </tr>))}
                </tbody>
              </table>
              <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">Los calendarios no se editan ni se borran: para cambiar uno, crea otro con una vigencia nueva.</p>
            </div>
          )}
        </div>

        <div className="card">
          <h2 className="mb-3 font-semibold text-slate-900">¿Cuándo le pagan a…?</h2>
          <select className="input mb-3" value={empId} onChange={e => setEmpId(e.target.value)}>
            <option value="">Selecciona un empleado</option>
            {employees.map(e => <option key={e.id} value={e.id}>{e.full_name}</option>)}
          </select>
          {emp && (resolved ? (
            <div className="space-y-3 text-sm">
              <div>
                <Badge tone="indigo">Por {SCOPE_LABEL[resolved.scope].toLowerCase()}</Badge>
                <p className="mt-1 text-slate-700">{describeSchedule(resolved)}</p>
              </div>
              <PeriodList schedule={resolved} from={today} count={4} />
            </div>
          ) : <Alert kind="warn">No hay un calendario vigente que aplique a este empleado.</Alert>)}
          {!emp && companyDefault && <><p className="mb-2 text-xs text-slate-500">Próximos pagos (calendario de empresa):</p><PeriodList schedule={companyDefault} from={today} count={4} /></>}
        </div>
      </div>

      {creating && <ScheduleForm companyId={companyId} employees={employees} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); load(); }} />}
    </>
  );
}

function PeriodList({ schedule, from, count }: { schedule: PaySchedule; from: string; count: number }) {
  const periods = nextPeriods(schedule, from, count);
  if (!periods.length) return <p className="text-sm text-slate-400">Sin periodos dentro de la vigencia.</p>;
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
      {periods.map(p => (
        <li key={p.end} className="flex items-center justify-between px-3 py-2">
          <span className="text-slate-500">{fmtDate(p.start)} – {fmtDate(p.end)}</span>
          <span className="font-medium text-slate-900" title={p.moved ? `Movido desde ${p.end} por fin de semana` : undefined}>
            {fmtDate(p.payDate)}{p.moved && ' *'}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ScheduleForm({ companyId, employees, onClose, onSaved }: { companyId: string; employees: Employee[]; onClose: () => void; onSaved: () => void }) {
  const { can } = useAuth();
  const { departments, groups, companyName } = useCompany();
  const today = todayISO();
  const [scope, setScope] = useState<ScheduleScope>('empresa');
  const [dept, setDept] = useState('');
  const [group, setGroup] = useState('');
  const [emp, setEmp] = useState('');
  const [frequency, setFrequency] = useState<PayFrequency>('quincenal');
  const [weekday, setWeekday] = useState(5);
  const [d1, setD1] = useState(15);
  const [d2, setD2] = useState(31);
  const [monthly, setMonthly] = useState(31);
  const [weekend, setWeekend] = useState<WeekendRule>('antes');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const deps = departments.filter(d => d.company_id === companyId && d.is_active);
  const grps = groups.filter(g => g.company_id === companyId && g.is_active);
  const groupRow = grps.find(g => g.id === group);

  const draft: PaySchedule = {
    id: 'nuevo', companyId, scope,
    departmentId: scope === 'departamento' ? dept || null : scope === 'grupo' ? groupRow?.department_id ?? null : null,
    groupId: scope === 'grupo' ? group || null : null,
    employeeId: scope === 'empleado' ? emp || null : null,
    frequency,
    weeklyWeekday: frequency === 'semanal' ? weekday : null,
    biweeklyDay1: frequency === 'quincenal' ? d1 : null,
    biweeklyDay2: frequency === 'quincenal' ? d2 : null,
    monthlyDay: frequency === 'mensual' ? monthly : null,
    weekendRule: weekend, effectiveFrom: from, effectiveTo: to || null, reason,
  };
  const problems = validateSchedule(draft);
  if (from && from < today) problems.push('La vigencia no puede empezar antes de hoy (los periodos pasados no se modifican).');
  const preview = problems.length === 0 ? nextPeriods(draft, from > today ? from : today, 4) : [];

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null);
    if (problems.length) return setErr(problems[0]);
    if (!can('pay_schedules', 'configure', { company: companyId, dept: draft.departmentId, group: draft.groupId, employee: draft.employeeId }))
      return setErr('No tienes permiso para configurar calendarios con este alcance.');
    setBusy(true);
    const { error } = await supabase.from('pay_schedules').insert({
      company_id: companyId, scope, department_id: draft.departmentId, group_id: draft.groupId, employee_id: draft.employeeId,
      frequency, weekly_weekday: draft.weeklyWeekday, biweekly_day_1: draft.biweeklyDay1, biweekly_day_2: draft.biweeklyDay2,
      monthly_day: draft.monthlyDay, weekend_rule: weekend, effective_from: from, effective_to: to || null, reason: reason.trim(),
    });
    setBusy(false);
    if (error) setErr(errorText(error)); else onSaved();
  }

  const dayOptions = Array.from({ length: 31 }, (_, i) => i + 1);
  const dayLabel = (n: number) => (n === 31 ? '31 (último día)' : String(n));

  return (
    <Modal title={`Nuevo calendario · ${companyName(companyId)}`} onClose={onClose} wide>
      <form onSubmit={submit} className="grid gap-5 md:grid-cols-2">
        <div className="space-y-3">
          <Field label="Aplica a">
            <select className="input" value={scope} onChange={e => setScope(e.target.value as ScheduleScope)}>
              {Object.entries(SCOPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          {scope === 'departamento' && <Field label="Departamento">
            <select className="input" value={dept} onChange={e => setDept(e.target.value)}><option value="">Selecciona…</option>
              {deps.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>}
          {scope === 'grupo' && <Field label="Grupo">
            <select className="input" value={group} onChange={e => setGroup(e.target.value)}><option value="">Selecciona…</option>
              {grps.map(g => <option key={g.id} value={g.id}>{departments.find(d => d.id === g.department_id)?.name} / {g.name}</option>)}</select></Field>}
          {scope === 'empleado' && <Field label="Empleado">
            <select className="input" value={emp} onChange={e => setEmp(e.target.value)}><option value="">Selecciona…</option>
              {employees.map(x => <option key={x.id} value={x.id}>{x.full_name}</option>)}</select></Field>}

          <Field label="Frecuencia">
            <select className="input" value={frequency} onChange={e => setFrequency(e.target.value as PayFrequency)}>
              <option value="semanal">Semanal</option><option value="quincenal">Quincenal</option><option value="mensual">Mensual</option>
            </select>
          </Field>
          {frequency === 'semanal' && <Field label="Día de pago">
            <select className="input" value={weekday} onChange={e => setWeekday(+e.target.value)}>
              {WEEKDAYS_ES.map((w, i) => <option key={i} value={i}>{w}</option>)}</select></Field>}
          {frequency === 'quincenal' && <div className="grid grid-cols-2 gap-3">
            <Field label="Primer día"><select className="input" value={d1} onChange={e => setD1(+e.target.value)}>{dayOptions.map(n => <option key={n} value={n}>{dayLabel(n)}</option>)}</select></Field>
            <Field label="Segundo día"><select className="input" value={d2} onChange={e => setD2(+e.target.value)}>{dayOptions.map(n => <option key={n} value={n}>{dayLabel(n)}</option>)}</select></Field>
          </div>}
          {frequency === 'mensual' && <Field label="Día del mes">
            <select className="input" value={monthly} onChange={e => setMonthly(+e.target.value)}>{dayOptions.map(n => <option key={n} value={n}>{dayLabel(n)}</option>)}</select></Field>}
          <Field label="Si cae en fin de semana">
            <select className="input" value={weekend} onChange={e => setWeekend(e.target.value as WeekendRule)}>
              {Object.entries(WEEKEND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Vigente desde"><input className="input" type="date" min={today} required value={from} onChange={e => setFrom(e.target.value)} /></Field>
            <Field label="Hasta (opcional)"><input className="input" type="date" min={from} value={to} onChange={e => setTo(e.target.value)} /></Field>
          </div>
          <Field label="Motivo del cambio"><input className="input" required placeholder="Ej. Acuerdo con el grupo Parkour" value={reason} onChange={e => setReason(e.target.value)} /></Field>
        </div>

        <div className="space-y-3">
          <div className="rounded-xl bg-slate-50 p-4">
            <div className="label">Vista previa</div>
            <p className="mb-3 text-sm text-slate-700">{describeSchedule(draft)}</p>
            {preview.length > 0 ? (
              <ul className="space-y-1 text-sm">{preview.map(p => (
                <li key={p.end} className="flex justify-between"><span className="text-slate-500">{fmtDate(p.start)} – {fmtDate(p.end)}</span>
                  <b>{fmtDate(p.payDate)}{p.moved && ' *'}</b></li>))}</ul>
            ) : <ul className="list-disc space-y-1 pl-4 text-sm text-amber-700">{problems.map(p => <li key={p}>{p}</li>)}</ul>}
            {preview.some(p => p.moved) && <p className="mt-2 text-xs text-slate-400">* Fecha movida por fin de semana. No se consideran días festivos.</p>}
          </div>
          <Alert kind="info">Este calendario no reemplaza filas anteriores: se agrega al historial y gana por prioridad y vigencia más reciente.</Alert>
          {err && <Alert>{err}</Alert>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
            <button className="btn-primary" disabled={busy || problems.length > 0}>{busy ? 'Guardando…' : 'Guardar calendario'}</button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
