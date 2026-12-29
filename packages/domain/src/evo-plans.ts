// Reporte de EVO «Mensual recurrente - cobro manual» (contratos vigentes por alumna):
//   ID cliente | Nombre | Apellido | Descripción | Inicio | Fin | Valor total | Monto pagado | Valor deudor actual
// Se puede subir más de un periodo: cuenta el más reciente de cada alumna.
import { evoMoney } from './evo-caja.ts';

export interface EvoPlanRow {
  evoId: string; name: string; description: string;   // sin el guion inicial: "3 Horas por Semana Gimnasia"
  start: string; end: string;                         // yyyy-mm-dd
  totalCents: number; paidCents: number; owedCents: number;
}
export interface EvoPlans { rows: EvoPlanRow[]; latestStart: string; older: EvoPlanRow[]; skipped: number }

const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();
const dmy = (s: string) => { const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const ym = (iso: string) => iso.slice(0, 7);

/** rows: filas de la hoja como arreglos (XLSX sheet_to_json con header: 1). */
export function parseEvoPlans(rows: unknown[][]): EvoPlans {
  const all: EvoPlanRow[] = []; let skipped = 0;
  for (const r of rows) {
    const c = r.map(txt);
    if (c.length < 9 || !/^\d+$/.test(c[0])) { skipped++; continue; }   // encabezados y renglón de totales
    const start = dmy(c[4]), end = dmy(c[5]);
    if (!start) { skipped++; continue; }
    all.push({ evoId: c[0], name: `${c[1]} ${c[2]}`.trim(), description: c[3].replace(/^-\s*/, '').trim(), start, end,
      totalCents: evoMoney(c[6]), paidCents: evoMoney(c[7]), owedCents: evoMoney(c[8]) });
  }
  // por alumna, el periodo (mes de inicio) más reciente; el mismo contrato repetido en varios archivos cuenta una vez
  const lastMonth = new Map<string, string>();
  for (const x of all) if (!lastMonth.has(x.evoId) || ym(x.start) > lastMonth.get(x.evoId)!) lastMonth.set(x.evoId, ym(x.start));
  const seen = new Set<string>(); const cur: EvoPlanRow[] = []; const older: EvoPlanRow[] = [];
  for (const x of [...all].sort((a, b) => b.start.localeCompare(a.start))) {
    const k = `${x.evoId}|${x.description.toLowerCase()}|${ym(x.start)}`; if (seen.has(k)) continue; seen.add(k);
    (ym(x.start) === lastMonth.get(x.evoId) ? cur : older).push(x);
  }
  const months = cur.map(x => ym(x.start)).sort();
  const latestStart = months.length ? months.reduce((a, b) => (months.filter(m => m === b).length > months.filter(m => m === a).length ? b : a)) : '';   // el mes más común
  return { rows: cur.sort((a, b) => a.name.localeCompare(b.name, 'es')), latestStart, older, skipped };
}

/** ¿El precio de EVO es el del plan, o el del plan con pronto pago u otro descuento automático? */
export function priceDiff(evoCents: number, planCents: number | null, earlyBps: readonly number[] = [500, 1000, 1500]): 'igual' | 'pronto_pago' | 'beca' | 'distinto' | 'sin_precio' {
  if (evoCents === 0) return 'beca';
  if (planCents === null) return 'sin_precio';
  if (Math.abs(evoCents - planCents) <= 100) return 'igual';
  if (earlyBps.some(b => Math.abs(evoCents - Math.round(planCents * (10000 - b) / 10000)) <= 100)) return 'pronto_pago';
  return 'distinto';
}
