import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, applyWeekendRule, describeSchedule, generatePeriods, lastDayOfMonth, nextPeriods,
  nominalDates, parseDate, resolveSchedule, validateSchedule, weekday,
  type EmployeeRef, type PaySchedule,
} from './pay-calendar.ts';

const base: PaySchedule = {
  id: 's', companyId: 'C', scope: 'empresa', departmentId: null, groupId: null, employeeId: null,
  frequency: 'quincenal', weeklyWeekday: null, biweeklyDay1: 15, biweeklyDay2: 31, monthlyDay: null,
  weekendRule: 'antes', effectiveFrom: '2026-01-01', effectiveTo: null, reason: 'inicial',
};
const sch = (p: Partial<PaySchedule>): PaySchedule => ({ ...base, ...p });
const emp: EmployeeRef = { id: 'E', companyId: 'C', departmentId: 'D', groupId: 'G' };

// ---------- Fechas ----------
test('fechas: suma de días cruza meses y años', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('fechas: último día del mes y años bisiestos', () => {
  assert.equal(lastDayOfMonth(2026, 2), 28);
  assert.equal(lastDayOfMonth(2028, 2), 29);
  assert.equal(lastDayOfMonth(2026, 4), 30);
});

test('fechas: rechaza fechas inexistentes', () => {
  assert.throws(() => parseDate('2026-02-30'));
  assert.throws(() => parseDate('19/11/2026'));
});

// ---------- Fin de semana ----------
test('fin de semana "antes": sábado y domingo pasan al viernes', () => {
  assert.equal(weekday('2026-11-14'), 6);
  assert.equal(applyWeekendRule('2026-11-14', 'antes'), '2026-11-13');
  assert.equal(applyWeekendRule('2026-11-15', 'antes'), '2026-11-13');
});

test('fin de semana "después": sábado y domingo pasan al lunes', () => {
  assert.equal(applyWeekendRule('2026-11-14', 'despues'), '2026-11-16');
  assert.equal(applyWeekendRule('2026-11-15', 'despues'), '2026-11-16');
});

test('fin de semana "ninguno" y días hábiles no se mueven', () => {
  assert.equal(applyWeekendRule('2026-11-15', 'ninguno'), '2026-11-15');
  assert.equal(applyWeekendRule('2026-11-19', 'antes'), '2026-11-19');
});

// ---------- Fechas nominales y periodos ----------
test('quincenal 15/31: el 31 significa último día del mes (febrero = 28)', () => {
  assert.deepEqual(nominalDates(base, '2026-02-01', '2026-04-30'),
    ['2026-02-15', '2026-02-28', '2026-03-15', '2026-03-31', '2026-04-15', '2026-04-30']);
});

test('quincenal: periodos 1–15 y 16–fin de mes, con regla de fin de semana', () => {
  const p = generatePeriods(base, '2026-11-01', '2026-11-30');
  assert.equal(p.length, 2);
  assert.deepEqual(p[0], { start: '2026-11-01', end: '2026-11-15', payDate: '2026-11-13', moved: true });
  assert.deepEqual(p[1], { start: '2026-11-16', end: '2026-11-30', payDate: '2026-11-30', moved: false });
});

test('quincenal en febrero: segundo periodo 16–28 y pago se adelanta del sábado al viernes', () => {
  const [, second] = generatePeriods(base, '2026-02-01', '2026-02-28');
  assert.deepEqual(second, { start: '2026-02-16', end: '2026-02-28', payDate: '2026-02-27', moved: true });
});

test('mensual día 31: un periodo por mes completo', () => {
  const s = sch({ frequency: 'mensual', biweeklyDay1: null, biweeklyDay2: null, monthlyDay: 31, weekendRule: 'ninguno' });
  const p = generatePeriods(s, '2026-01-01', '2026-03-31');
  assert.deepEqual(p.map(x => [x.start, x.end]),
    [['2026-01-01', '2026-01-31'], ['2026-02-01', '2026-02-28'], ['2026-03-01', '2026-03-31']]);
});

test('semanal viernes: periodos de 7 días que terminan en viernes', () => {
  const s = sch({ frequency: 'semanal', biweeklyDay1: null, biweeklyDay2: null, weeklyWeekday: 5 });
  const p = generatePeriods(s, '2026-11-01', '2026-11-30');
  assert.deepEqual(p.map(x => x.end), ['2026-11-06', '2026-11-13', '2026-11-20', '2026-11-27']);
  assert.equal(p[0].start, '2026-10-31');
  assert.ok(p.every(x => !x.moved));
});

test('los periodos respetan la vigencia del calendario', () => {
  const s = sch({ effectiveFrom: '2026-11-10', effectiveTo: '2026-12-20' });
  assert.deepEqual(generatePeriods(s, '2026-11-01', '2027-01-31').map(x => x.end),
    ['2026-11-15', '2026-11-30', '2026-12-15']);
});

test('siguientes periodos: devuelve exactamente los pedidos', () => {
  const p = nextPeriods(base, '2026-11-19', 3);
  assert.deepEqual(p.map(x => x.end), ['2026-11-30', '2026-12-15', '2026-12-31']);
});

// ---------- Resolución (espejo de app.effective_schedule) ----------
test('resolución: empleado > grupo > departamento > empresa', () => {
  const list = [
    sch({ id: 'emp', scope: 'empresa' }),
    sch({ id: 'dep', scope: 'departamento', departmentId: 'D' }),
    sch({ id: 'grp', scope: 'grupo', departmentId: 'D', groupId: 'G' }),
    sch({ id: 'yo', scope: 'empleado', employeeId: 'E' }),
  ];
  assert.equal(resolveSchedule(emp, list, '2026-11-19')?.id, 'yo');
  assert.equal(resolveSchedule(emp, list.slice(0, 3), '2026-11-19')?.id, 'grp');
  assert.equal(resolveSchedule(emp, list.slice(0, 2), '2026-11-19')?.id, 'dep');
  assert.equal(resolveSchedule({ ...emp, id: 'E2', departmentId: 'OTRO', groupId: null }, list, '2026-11-19')?.id, 'emp');
});

test('resolución: una vigencia vencida no aplica y se cae al siguiente nivel', () => {
  const list = [sch({ id: 'emp' }), sch({ id: 'yo', scope: 'empleado', employeeId: 'E', effectiveTo: '2026-10-31' })];
  assert.equal(resolveSchedule(emp, list, '2026-10-31')?.id, 'yo');
  assert.equal(resolveSchedule(emp, list, '2026-11-01')?.id, 'emp');
});

test('resolución: en el mismo nivel gana la vigencia más reciente; nunca otra empresa', () => {
  const list = [
    sch({ id: 'viejo', effectiveFrom: '2026-01-01' }),
    sch({ id: 'nuevo', effectiveFrom: '2026-11-01', frequency: 'mensual', monthlyDay: 31 }),
    sch({ id: 'ajeno', companyId: 'OTRA', scope: 'empleado', employeeId: 'E' }),
  ];
  assert.equal(resolveSchedule(emp, list, '2026-10-15')?.id, 'viejo');
  assert.equal(resolveSchedule(emp, list, '2026-11-19')?.id, 'nuevo');
  assert.equal(resolveSchedule({ ...emp, companyId: 'X' }, list, '2026-11-19'), null);
});

// ---------- Validación y texto ----------
test('validación: espejo de las restricciones de la tabla', () => {
  assert.deepEqual(validateSchedule(base), []);
  assert.ok(validateSchedule(sch({ biweeklyDay1: 20, biweeklyDay2: 15 })).length > 0);
  assert.ok(validateSchedule(sch({ reason: '  ' })).length > 0);
  assert.ok(validateSchedule(sch({ scope: 'grupo' })).length > 0);
  assert.ok(validateSchedule(sch({ effectiveTo: '2025-12-31' })).length > 0);
  assert.ok(validateSchedule(sch({ frequency: 'semanal' })).length > 0);
});

test('descripción legible para la interfaz', () => {
  assert.equal(describeSchedule(base),
    'Quincenal, día 15 y último día del mes; si cae en fin de semana se paga el viernes anterior');
  assert.equal(describeSchedule(sch({ frequency: 'semanal', weeklyWeekday: 5 })), 'Semanal, cada viernes');
});
