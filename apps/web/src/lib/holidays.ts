import { useEffect, useState } from 'react';
import { supabase } from './supabase';

/**
 * Días sin clases de cada sucursal:
 *  - eventos del calendario de tipo «Día festivo / sin clases»
 *  - días inhábiles para todo el personal (Asistencia → Días inhábiles y vacaciones)
 * Esos días no se toma lista, no cuentan como falta de alumnas ni de maestros y no hay calentamiento.
 * Clave: `${company_id}|${YYYY-MM-DD}` → nombre del festivo.
 */
export type Holidays = Record<string, string>;
const plus = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export async function loadHolidays(companyIds: string[], from: string, to: string): Promise<Holidays> {
  const out: Holidays = {}; if (!companyIds.length) return out;
  const [ev, off] = await Promise.all([
    supabase.from('calendar_events').select('company_id,date,end_date,title').in('company_id', companyIds).eq('kind', 'festivo').is('cancelled_at', null).lte('date', to),
    supabase.from('day_offs').select('company_id,date_from,date_to,title').in('company_id', companyIds).eq('kind', 'inhabil').eq('all_employees', true).is('cancelled_at', null).lte('date_from', to).gte('date_to', from),
  ]);
  const add = (co: string, a: string, b: string, title: string) => { for (let d = a < from ? from : a; d <= b && d <= to; d = plus(d, 1)) out[`${co}|${d}`] ??= title; };
  for (const e of (ev.data ?? []) as { company_id: string; date: string; end_date: string | null; title: string }[]) add(e.company_id, e.date, e.end_date ?? e.date, e.title);
  for (const o of (off.data ?? []) as { company_id: string; date_from: string; date_to: string; title: string }[]) add(o.company_id, o.date_from, o.date_to, o.title);
  return out;
}

export function useHolidays(companyIds: string[], from: string, to: string) {
  const [h, setH] = useState<Holidays>({});
  const key = companyIds.join(',');
  useEffect(() => { let alive = true; loadHolidays(companyIds, from, to).then(x => { if (alive) setH(x); }).catch(() => {}); return () => { alive = false; }; }, [key, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  return { holidays: h, off: (co: string | undefined, date: string) => (co ? h[`${co}|${date}`] ?? null : null) };
}
