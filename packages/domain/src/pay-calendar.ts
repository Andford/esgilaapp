// Etapa 5: calendarios de pago. Espejo en TypeScript de app.effective_schedule (0005)
// y de las restricciones CHECK de public.pay_schedules. Sin dependencias.
// Fechas siempre como texto 'YYYY-MM-DD' y aritmética en UTC (sin husos horarios).
// NO considera días festivos: solo fines de semana (sábado y domingo).

export type PayFrequency = 'semanal' | 'quincenal' | 'mensual';
export type WeekendRule = 'antes' | 'despues' | 'ninguno';
export type ScheduleScope = 'empresa' | 'departamento' | 'grupo' | 'empleado';
export type ISODate = string;

export interface PaySchedule {
  id: string;
  companyId: string;
  scope: ScheduleScope;
  departmentId: string | null;
  groupId: string | null;
  employeeId: string | null;
  frequency: PayFrequency;
  weeklyWeekday: number | null;   // 0 domingo … 6 sábado
  biweeklyDay1: number | null;    // 1..31
  biweeklyDay2: number | null;    // 1..31 (31 = último día del mes)
  monthlyDay: number | null;      // 1..31 (31 = último día del mes)
  weekendRule: WeekendRule;
  effectiveFrom: ISODate;
  effectiveTo: ISODate | null;    // null = permanente
  reason: string;
  createdAt?: string;             // desempate, igual que en SQL
}

export interface EmployeeRef {
  id: string;
  companyId: string;
  departmentId: string;
  groupId: string | null;
}

export interface PayPeriod {
  start: ISODate;      // primer día del periodo
  end: ISODate;        // último día del periodo (= fecha nominal de pago)
  payDate: ISODate;    // fecha real de pago tras aplicar la regla de fin de semana
  moved: boolean;      // true si la regla de fin de semana movió la fecha
}

export const WEEKDAYS_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

// ---------- Fechas ----------
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseDate(iso: ISODate): Date {
  const m = DATE_RE.exec(iso);
  if (!m) throw new Error(`Fecha inválida: ${iso}`);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3])
    throw new Error(`Fecha inexistente: ${iso}`);
  return d;
}

export function toISO(d: Date): ISODate {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function addDays(iso: ISODate, n: number): ISODate {
  const d = parseDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}

export function weekday(iso: ISODate): number { return parseDate(iso).getUTCDay(); }

export function lastDayOfMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

/** Día del mes acotado: 31 en febrero = 28/29, 31 en abril = 30. */
function clampedDate(year: number, month1: number, day: number): ISODate {
  const d = Math.min(day, lastDayOfMonth(year, month1));
  return `${year}-${String(month1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// ---------- Validación (espejo de los CHECK de 0005) ----------
export function validateSchedule(s: Omit<PaySchedule, 'id'>): string[] {
  const e: string[] = [];
  const inRange = (v: number | null, lo: number, hi: number) => v === null || (Number.isInteger(v) && v >= lo && v <= hi);

  if (!s.reason || s.reason.trim().length === 0) e.push('El motivo es obligatorio.');
  try { parseDate(s.effectiveFrom); } catch { e.push('La fecha de inicio de vigencia no es válida.'); }
  if (s.effectiveTo !== null) {
    try { parseDate(s.effectiveTo); if (s.effectiveTo < s.effectiveFrom) e.push('La vigencia termina antes de empezar.'); }
    catch { e.push('La fecha de fin de vigencia no es válida.'); }
  }

  const scopeOk =
    (s.scope === 'empresa' && !s.departmentId && !s.groupId && !s.employeeId) ||
    (s.scope === 'departamento' && !!s.departmentId && !s.groupId && !s.employeeId) ||
    (s.scope === 'grupo' && !!s.groupId && !s.employeeId) ||
    (s.scope === 'empleado' && !!s.employeeId);
  if (!scopeOk) e.push('El alcance no coincide con el destino (empresa, departamento, grupo o empleado).');

  if (!inRange(s.weeklyWeekday, 0, 6)) e.push('El día de la semana debe estar entre 0 (domingo) y 6 (sábado).');
  if (!inRange(s.biweeklyDay1, 1, 31) || !inRange(s.biweeklyDay2, 1, 31) || !inRange(s.monthlyDay, 1, 31))
    e.push('Los días del mes deben estar entre 1 y 31.');

  if (s.frequency === 'semanal' && s.weeklyWeekday === null) e.push('Falta el día de pago semanal.');
  if (s.frequency === 'quincenal') {
    if (s.biweeklyDay1 === null || s.biweeklyDay2 === null) e.push('Faltan los dos días de pago quincenal.');
    else if (!(s.biweeklyDay1 < s.biweeklyDay2)) e.push('El primer día quincenal debe ser menor que el segundo.');
  }
  if (s.frequency === 'mensual' && s.monthlyDay === null) e.push('Falta el día de pago mensual.');
  return e;
}

// ---------- Resolución (espejo de app.effective_schedule) ----------
const SCOPE_PRIORITY: Record<ScheduleScope, number> = { empleado: 1, grupo: 2, departamento: 3, empresa: 4 };

export function isActiveOn(s: PaySchedule, date: ISODate): boolean {
  return s.effectiveFrom <= date && (s.effectiveTo === null || s.effectiveTo >= date);
}

/** Prioridad: empleado > grupo > departamento > empresa; luego vigencia más reciente; luego la última creada. */
export function resolveSchedule(emp: EmployeeRef, schedules: PaySchedule[], date: ISODate): PaySchedule | null {
  const candidates = schedules.filter(s =>
    s.companyId === emp.companyId && isActiveOn(s, date) && (
      (s.scope === 'empleado' && s.employeeId === emp.id) ||
      (s.scope === 'grupo' && emp.groupId !== null && s.groupId === emp.groupId) ||
      (s.scope === 'departamento' && s.departmentId === emp.departmentId) ||
      s.scope === 'empresa'));
  candidates.sort((a, b) =>
    SCOPE_PRIORITY[a.scope] - SCOPE_PRIORITY[b.scope] ||
    (a.effectiveFrom < b.effectiveFrom ? 1 : a.effectiveFrom > b.effectiveFrom ? -1 : 0) ||
    ((a.createdAt ?? '') < (b.createdAt ?? '') ? 1 : (a.createdAt ?? '') > (b.createdAt ?? '') ? -1 : 0));
  return candidates[0] ?? null;
}

// ---------- Fin de semana ----------
export function applyWeekendRule(date: ISODate, rule: WeekendRule): ISODate {
  const wd = weekday(date);
  if (rule === 'ninguno' || (wd !== 0 && wd !== 6)) return date;
  if (rule === 'antes') return addDays(date, wd === 6 ? -1 : -2);   // al viernes
  return addDays(date, wd === 6 ? 2 : 1);                           // al lunes
}

// ---------- Fechas nominales ----------
/** Fechas nominales de corte/pago en [from, to] (sin aplicar fin de semana). */
export function nominalDates(s: PaySchedule, from: ISODate, to: ISODate): ISODate[] {
  if (to < from) return [];
  const out: ISODate[] = [];
  if (s.frequency === 'semanal') {
    const target = s.weeklyWeekday!;
    let d = addDays(from, (target - weekday(from) + 7) % 7);
    while (d <= to) { out.push(d); d = addDays(d, 7); }
    return out;
  }
  const days = s.frequency === 'quincenal' ? [s.biweeklyDay1!, s.biweeklyDay2!] : [s.monthlyDay!];
  const f = parseDate(from);
  let y = f.getUTCFullYear(); let m = f.getUTCMonth() + 1;
  for (;;) {
    const first = `${y}-${String(m).padStart(2, '0')}-01`;
    if (first > to) break;
    const seen = new Set<string>();
    for (const day of days) {
      const d = clampedDate(y, m, day);
      if (!seen.has(d) && d >= from && d <= to) { out.push(d); seen.add(d); }
    }
    m++; if (m > 12) { m = 1; y++; }
  }
  return out;
}

/** Fecha nominal inmediatamente anterior a `date` (para saber dónde empieza un periodo). */
function previousNominal(s: PaySchedule, date: ISODate): ISODate {
  const window = s.frequency === 'mensual' ? 62 : s.frequency === 'quincenal' ? 32 : 7;
  const list = nominalDates(s, addDays(date, -window), addDays(date, -1));
  if (list.length === 0) throw new Error('No se encontró fecha nominal anterior');
  return list[list.length - 1];
}

/**
 * Periodos cuyo fin (fecha nominal) cae en [from, to] y dentro de la vigencia del calendario.
 * Un periodo va del día siguiente al corte anterior hasta el corte actual.
 * Ej. quincenal 15/31: 1–15 y 16–fin de mes.
 */
export function generatePeriods(s: PaySchedule, from: ISODate, to: ISODate): PayPeriod[] {
  const lo = from > s.effectiveFrom ? from : s.effectiveFrom;
  const hi = s.effectiveTo !== null && s.effectiveTo < to ? s.effectiveTo : to;
  return nominalDates(s, lo, hi).map(end => {
    const payDate = applyWeekendRule(end, s.weekendRule);
    return { start: addDays(previousNominal(s, end), 1), end, payDate, moved: payDate !== end };
  });
}

/** Siguientes `count` periodos a partir de `from` (inclusive). */
export function nextPeriods(s: PaySchedule, from: ISODate, count: number): PayPeriod[] {
  const horizon = s.frequency === 'semanal' ? 7 * count + 7 : s.frequency === 'quincenal' ? 16 * count + 31 : 31 * count + 31;
  return generatePeriods(s, from, addDays(from, horizon)).slice(0, count);
}

// ---------- Texto para la UI ----------
const dayText = (d: number) => (d === 31 ? 'último día del mes' : `día ${d}`);
const WEEKEND_TEXT: Record<WeekendRule, string> = {
  antes: 'si cae en fin de semana se paga el viernes anterior',
  despues: 'si cae en fin de semana se paga el lunes siguiente',
  ninguno: 'se paga aunque caiga en fin de semana',
};

export function describeSchedule(s: Pick<PaySchedule, 'frequency' | 'weeklyWeekday' | 'biweeklyDay1' | 'biweeklyDay2' | 'monthlyDay' | 'weekendRule'>): string {
  let base: string;
  if (s.frequency === 'semanal') base = `Semanal, cada ${WEEKDAYS_ES[s.weeklyWeekday ?? 0]}`;
  else if (s.frequency === 'quincenal') base = `Quincenal, ${dayText(s.biweeklyDay1 ?? 15)} y ${dayText(s.biweeklyDay2 ?? 31)}`;
  else base = `Mensual, ${dayText(s.monthlyDay ?? 31)}`;
  const weekdayPay = s.frequency === 'semanal' && s.weeklyWeekday !== 0 && s.weeklyWeekday !== 6;
  return weekdayPay ? base : `${base}; ${WEEKEND_TEXT[s.weekendRule]}`;
}
