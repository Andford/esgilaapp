import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEvoPlans, priceDiff } from './evo-plans.ts';

const H = ['ID cliente', 'Nombre', 'Apellido', 'Descripción', 'Inicio', 'Fin', 'Valor total:', 'Monto pagado', 'Valor deudor actual'];
test('lee el reporte y se queda con el periodo más reciente de cada alumna', () => {
  const rows = [
    ['Tipo', 'Cantidad', 'Valor total:', 'Monto pagado', 'Valor deudor actual'],
    ['Mensual recurrente - cobro manual', '252', '475494.0000', '213724.0000', '261770.0000'],
    H,
    ['1359', 'Gia MIranda', 'Gonzalez Moreno', '-2 Horas por Semana Baby Gym', '05/12/2026', '04/01/2027', '$ 1495.0000', '$ 1495.0000', '$'],
    ['1359', 'Gia MIranda', 'Gonzalez Moreno', '-2 Horas por Semana Baby Gym', '05/11/2026', '04/12/2026', '$ 1495.0000', '$ 1495.0000', '$'],
    ['324', 'Sara Emilia', 'Duron Delgadillo', '-2 Horas por Semana Telas', '05/12/2026', '04/01/2027', '$ 1585.0000', '$ 1585.0000', '$'],
    ['324', 'Sara Emilia', 'Duron Delgadillo', '-3 Horas por Semana Gimnasia', '05/12/2026', '04/01/2027', '$ 2015.0000', '$', '$ 2015.0000'],
    ['777', 'Ana', 'Solo Noviembre', '-3 Horas por Semana Gimnasia', '05/11/2026', '04/12/2026', '$ 2015.0000', '$ 2015.0000', '$'],
    ['912', 'Melanie', 'Morales', '-Pre-Equipo', '05/12/2026', '04/01/2027', '$ 3230.0000', '$ 3230.0000', '$'],
  ];
  const r = parseEvoPlans(rows);
  assert.equal(r.skipped, 3);
  assert.equal(r.rows.length, 5);   // Gia (dic), Sara ×2, Ana (nov: es lo más reciente que hay de ella), Melanie
  assert.equal(r.older.length, 1);  // Gia noviembre
  assert.equal(r.latestStart, '2026-12');
  const sara = r.rows.filter(x => x.evoId === '324');
  assert.deepEqual(sara.map(x => x.description).sort(), ['2 Horas por Semana Telas', '3 Horas por Semana Gimnasia']);
  assert.equal(sara.find(x => x.description.includes('Gimnasia'))!.owedCents, 201500);
  assert.equal(r.rows.find(x => x.evoId === '912')!.description, 'Pre-Equipo');
  assert.equal(r.rows.find(x => x.evoId === '1359')!.start, '2026-12-05');
});

test('compara el precio de EVO con el del plan', () => {
  assert.equal(priceDiff(201500, 201500), 'igual');
  assert.equal(priceDiff(191425, 201500), 'pronto_pago');   // 5 %
  assert.equal(priceDiff(0, 201500), 'beca');
  assert.equal(priceDiff(149500, 158500), 'distinto');
  assert.equal(priceDiff(149500, null), 'sin_precio');
});
