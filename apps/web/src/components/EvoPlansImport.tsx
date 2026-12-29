import { useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { formatMXN } from '../lib/money';
import { parseEvoPlans, priceDiff, type EvoPlans, type EvoPlanRow } from '@domain/evo-plans';
import { planFromEvo } from '@domain/evo-caja';
import { REASONS } from './Students';

// Importar los planes vigentes de las alumnas desde el reporte de EVO «Mensual recurrente - cobro manual».
const field = 'rounded-lg border border-slate-200 px-2 py-1 text-sm';
const money = (c: number) => formatMXN(Math.round(c));
const SKIP = '';
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const prevM = (ym: string) => { const d = new Date(`${ym}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); return d.toISOString().slice(0, 7); };
const ml = (ym: string) => `${MES[+ym.slice(5, 7) - 1]} ${ym.slice(0, 4)}`;
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const isBeca = (d: string) => /\bbeca\b/i.test(d);
/** "3 Horas por Semana Gimnasia BECA" → plan «Gimnasia · 3 horas por semana» (la beca va aparte) */
const evoPlan = (d: string) => planFromEvo(d.replace(/\bbeca\b/ig, '').replace(/\s+/g, ' ').trim());
/** Solo se sugiere un plan si coinciden la disciplina y las horas (no adivinar Parkour = Gimnasia). */
function matchPlan(d: string, plans: Plan[]): Plan | null {
  const np = evoPlan(d);
  return plans.find(p => p.kind !== 'familiar' && norm(p.discipline) === norm(np.discipline) && (np.hours === null ? norm(p.name) === norm(np.name) : Number(p.hours_per_week) === np.hours)) ?? null;
}

interface Plan { id: string; discipline: string; name: string; hours_per_week: number | null; price_cents: number | null; kind: string; is_active: boolean }
interface Stu { id: string; evo_id: string | null; full_name: string; withdrawn_on: string | null; kind: string }
interface Sub { id: string; student_id: string; plan_id: string; start_month: string; end_month: string | null }
interface Enr { student_id: string; class_id: string; weekdays: number[]; month: string; class_groups: { activity: string; discipline: string | null } | null }
interface Ctx { plans: Plan[]; stu: Map<string, Stu>; subs: Sub[]; enr: Enr[]; saved: Record<string, string> }
interface Choice { on: boolean; beca: boolean; special: boolean; replace: boolean }

export default function EvoPlansImport({ co }: { co: string }) {
  const [rep, setRep] = useState<EvoPlans | null>(null); const [files, setFiles] = useState(''); const [ctx, setCtx] = useState<Ctx | null>(null);
  const [map, setMap] = useState<Record<string, string>>({});   // descripción → plan_id o '' (no importar)
  const [ch, setCh] = useState<Record<string, Choice>>({}); const [view, setView] = useState<'todas' | 'revisar'>('revisar');
  const [msg, setMsg] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [done, setDone] = useState<string | null>(null); const [last, setLast] = useState<File[]>([]);
  const [bajaCh, setBajaCh] = useState<Record<string, boolean>>({}); const [reason, setReason] = useState('Sin respuesta (dejó de venir)');

  async function read(list: File[], keepDone = false) {
    setMsg(null); if (!keepDone) setDone(null); setBusy(true); setLast(list);
    try {
      const XLSX = await import('xlsx'); const rows: unknown[][] = [];
      for (const f of list) {
        const head = new TextDecoder().decode((await f.slice(0, 200).arrayBuffer()));
        if (/<(table|head|html)/i.test(head)) {
          // el «.xls» de EVO en realidad es una página HTML con tablas (a veces una dentro de otra): se lee renglón por renglón
          const doc = new DOMParser().parseFromString(await f.text(), 'text/html');
          for (const tr of Array.from(doc.querySelectorAll('tr'))) rows.push(Array.from(tr.children).map(td => td.textContent ?? ''));
        } else { const wb = XLSX.read(await f.arrayBuffer()); for (const n of wb.SheetNames) rows.push(...XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, raw: false, defval: '' })); }
      }
      const r = parseEvoPlans(rows);
      if (!r.rows.length) { setBusy(false); return setMsg('No encontré contratos. ¿Es el reporte «Mensual recurrente - cobro manual» de EVO?'); }
      const minMonth = [...r.rows.map(x => x.start)].sort()[0].slice(0, 7);
      const [p, s, sb, e, ec] = await Promise.all([
        supabase.from('plans_v').select('id,discipline,name,hours_per_week,price_cents,kind,is_active').eq('company_id', co),
        supabase.from('students').select('id,evo_id,full_name,withdrawn_on,kind').eq('company_id', co).not('evo_id', 'is', null).limit(5000),
        supabase.from('subscriptions').select('id,student_id,plan_id,start_month,end_month').eq('company_id', co).is('cancelled_at', null).not('student_id', 'is', null).limit(5000),
        supabase.from('student_enrollments').select('student_id,class_id,weekdays,month,class_groups(activity,discipline)').eq('company_id', co).gte('month', `${minMonth}-01`).limit(5000),
        supabase.from('evo_concepts').select('description,plan_id').eq('company_id', co).eq('target', 'plan'),
      ]);
      const err = p.error ?? s.error ?? sb.error ?? e.error; if (err) throw err;
      const plans = (p.data as Plan[]) ?? [];
      const saved = Object.fromEntries(((ec.data ?? []) as { description: string; plan_id: string | null }[]).filter(x => x.plan_id).map(x => [norm(x.description), x.plan_id!]));
      const c: Ctx = { plans, stu: new Map(((s.data as Stu[]) ?? []).map(x => [x.evo_id!, x])), subs: (sb.data as Sub[]) ?? [], enr: (e.data as unknown as Enr[]) ?? [], saved };
      const m: Record<string, string> = {};
      for (const d of new Set(r.rows.map(x => x.description))) {
        const sv = saved[norm(d)]; const sg = matchPlan(d, plans);
        m[d] = sv && plans.some(x => x.id === sv) ? sv : sg?.id ?? SKIP;
      }
      setRep(r); setCtx(c); setMap(m); setCh({}); setBajaCh({}); setFiles(list.map(f => f.name).join(', '));
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }

  // cada contrato con lo que se va a hacer
  const rows = useMemo(() => {
    if (!rep || !ctx) return [];
    const byStudentImport = new Map<string, EvoPlanRow[]>();
    for (const r of rep.rows) (byStudentImport.get(r.evoId) ?? byStudentImport.set(r.evoId, []).get(r.evoId)!).push(r);
    return rep.rows.map((r, i) => {
      const key = `${r.evoId}|${i}`; const m = `${r.start.slice(0, 7)}-01`;
      const st = ctx.stu.get(r.evoId) ?? null;
      const pid = map[r.description] ?? SKIP; const plan = ctx.plans.find(x => x.id === pid) ?? null;
      const cur = st ? ctx.subs.filter(x => x.student_id === st.id && x.start_month <= m && (!x.end_month || x.end_month >= m)) : [];
      const has = !!plan && cur.some(x => x.plan_id === plan.id);
      const importPlans = (byStudentImport.get(r.evoId) ?? []).map(x => map[x.description]);
      const others = cur.filter(x => !importPlans.includes(x.plan_id));
      const pd = priceDiff(r.totalCents, plan?.price_cents ?? null);
      const old = r.start.slice(0, 7) < rep.latestStart;   // ya no aparece en el periodo más reciente (¿se dio de baja?)
      // grupo y días: de su lista de EVO de ese mes (o el más cercano), el que coincide con la disciplina del plan
      const mine = ctx.enr.filter(x => x.student_id === st?.id).sort((a, b) => Math.abs(+a.month.slice(5, 7) - +m.slice(5, 7)) - Math.abs(+b.month.slice(5, 7) - +m.slice(5, 7)));
      const disc = norm(plan?.discipline ?? evoPlan(r.description).discipline);
      const g = mine.find(x => x.class_groups && (norm(x.class_groups.discipline ?? '') === disc || norm(x.class_groups.activity).includes(disc) || disc.includes(norm(x.class_groups.activity)))) ?? (mine.length && (byStudentImport.get(r.evoId) ?? []).length === 1 ? mine[0] : undefined);
      const def: Choice = { on: !has && !!pid && pid !== SKIP && !old && !(st?.withdrawn_on), beca: pd === 'beca' || isBeca(r.description), special: false, replace: others.length > 0 && (byStudentImport.get(r.evoId) ?? []).length === 1 };
      const c = { ...def, ...ch[key] };
      const status = !pid ? 'sin_plan' : has ? 'ya' : !st ? 'nueva' : others.length ? 'cambio' : 'nuevo';
      return { key, r, m, st, plan, pid, has, others, pd, old, g, c, status };
    });
  }, [rep, ctx, map, ch]);
  // Las que ya no aparecen en el mes más reciente → baja (último mes = el anterior a que dejaron de aparecer)
  const bajas = useMemo(() => {
    if (!rep || !ctx || !rep.latestStart) return [];
    const latest = rep.latestStart; const inLatest = new Set(rep.rows.filter(r => r.start.slice(0, 7) === latest).map(r => r.evoId));
    const out: { st: Stu; last: string; why: string; def: boolean }[] = []; const seen = new Set<string>();
    // a) venían en un mes anterior del reporte y ya no están en el último
    for (const r of rep.rows) {
      if (inLatest.has(r.evoId) || seen.has(r.evoId)) continue;
      const st = ctx.stu.get(r.evoId); if (!st || st.withdrawn_on || st.kind !== 'alumna') continue;
      seen.add(r.evoId); out.push({ st, last: prevM(latest), why: `Estaba en EVO en ${ml(r.start.slice(0, 7))} y en ${ml(latest)} ya no`, def: true });
    }
    // b) tienen plan en la app ese mes pero no vienen en el reporte (pueden tener otro tipo de contrato en EVO)
    const m = `${latest}-01`;
    for (const st of ctx.stu.values()) {
      if (!st.evo_id || inLatest.has(st.evo_id) || seen.has(st.evo_id) || st.withdrawn_on || st.kind !== 'alumna') continue;
      if (!ctx.subs.some(x => x.student_id === st.id && x.start_month <= m && (!x.end_month || x.end_month >= m))) continue;
      seen.add(st.evo_id); out.push({ st, last: prevM(latest), why: `Tiene plan en la app pero no viene en el reporte de ${ml(latest)}`, def: false });
    }
    return out.sort((a, b) => a.st.full_name.localeCompare(b.st.full_name, 'es'));
  }, [rep, ctx]);
  const bajaOn = (id: string, def: boolean) => bajaCh[id] ?? def;
  const toWithdraw = bajas.filter(b => bajaOn(b.st.id, b.def));
  const set = (key: string, p: Partial<Choice>) => setCh(x => ({ ...x, [key]: { ...(rows.find(r => r.key === key)!.c), ...p } }));
  const planName = (id: string) => { const p = ctx?.plans.find(x => x.id === id); return p ? `${p.discipline} · ${p.name}` : '—'; };
  const descs = useMemo(() => { const c = new Map<string, { n: number; prices: number[] }>(); for (const r of rep?.rows ?? []) { const x = c.get(r.description) ?? { n: 0, prices: [] }; x.n++; x.prices.push(r.totalCents); c.set(r.description, x); } return [...c.entries()].sort((a, b) => b[1].n - a[1].n); }, [rep]);
  const modePrice = (ps: number[]) => { const f = new Map<number, number>(); for (const p of ps.filter(Boolean)) f.set(p, (f.get(p) ?? 0) + 1); return [...f.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0; };
  const toImport = rows.filter(x => x.c.on && x.pid);
  const shown = view === 'todas' ? rows : rows.filter(x => x.status !== 'ya' && (x.status !== 'nuevo' || x.pd === 'distinto' || x.pd === 'beca' || x.pd === 'sin_precio' || !x.g || x.old));

  async function run() {
    if (!ctx || !rep) return;
    setBusy(true); setMsg(null); setDone(null);
    // 2) los planes de las alumnas
    const payload = toImport.map(x => {
      const pid = x.pid;
      const planPrice = ctx.plans.find(p => p.id === pid)?.price_cents ?? null;
      return { evo_id: x.r.evoId, name: x.r.name, description: x.r.description, start_month: x.m, plan_id: pid, class_id: x.g?.class_id ?? null, weekdays: x.g?.weekdays ?? [],
        beca: x.c.beca, discount_cents: x.c.special && planPrice !== null && x.r.totalCents < planPrice ? planPrice - x.r.totalCents : 0, replace: x.c.replace && x.others.length > 0, create_student: !x.st };
    });
    let c = 0, s = 0, n = 0, rp = 0; const errs: string[] = [];
    for (let i = 0; i < payload.length; i += 100) {
      const { data, error } = await supabase.rpc('import_evo_plans', { p_company: co, p_rows: payload.slice(i, i + 100) });
      if (error) { errs.push(error.message); break; }
      const d = data as { created: number; skipped: number; students: number; replaced: number; errors: string[] };
      c += d.created; s += d.skipped; n += d.students; rp += d.replaced; errs.push(...d.errors);
    }
    let nb = 0;
    for (const b of toWithdraw) {
      const { error } = await supabase.rpc('withdraw_student', { p_student: b.st.id, p_reason: reason, p_note: `Importación de EVO: ${b.why}`, p_last_month: `${b.last}-01` });
      if (error) errs.push(`${b.st.full_name} (baja): ${error.message}`); else nb++;
    }
    setBusy(false);
    setDone(`Listo: ${c} alumnas agregadas a su plan${nb ? `, ${nb} dadas de baja` : ''}${n ? `, ${n} alumnas nuevas` : ''}${rp ? `, ${rp} planes anteriores terminados por cambio` : ''}${s ? `, ${s} ya los tenían` : ''}.` + (errs.length ? `\nNo se pudieron: ${errs.join(' · ')}` : ''));
    await read(last, true);   // se vuelve a leer: ahora salen como «Ya lo tiene»
  }

  const badge: Record<string, [string, string]> = { nuevo: ['Nuevo', 'bg-green-100 text-green-800'], nueva: ['Alumna nueva', 'bg-sky-100 text-sky-800'], cambio: ['Cambio de plan', 'bg-amber-100 text-amber-800'],
    ya: ['Ya lo tiene', 'bg-slate-100 text-slate-500'], sin_plan: ['Sin plan', 'bg-red-100 text-red-700'] };
  const pdTxt: Record<string, [string, string]> = { igual: ['igual', 'text-green-700'], pronto_pago: ['con pronto pago', 'text-green-700'], beca: ['$0 (beca)', 'text-violet-700'], distinto: ['distinto', 'text-amber-700'], sin_precio: ['el plan no tiene precio', 'text-red-700'] };
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-white p-4 text-sm shadow-sm">
        <p className="font-semibold">Agregar las alumnas a sus planes (desde EVO)</p>
        <p className="mt-1 text-slate-600">En EVO: reporte <b>Mensual recurrente - cobro manual</b> → descargar. Puedes subir varios meses: cuenta el más reciente de cada alumna. No se crean planes: cada alumna se agrega a un plan que ya existe en la app, como en una lista. Antes de guardar verás qué se va a hacer con cada una; se puede volver a importar sin duplicar.</p>
        <input className="mt-2" type="file" multiple accept=".xls,.xlsx,.html,.csv" disabled={busy} onChange={e => e.target.files?.length && read([...e.target.files])} />
        {files && <p className="mt-1 text-xs text-slate-500">{files}</p>}
      </div>
      {busy && <p className="text-sm text-slate-500">Trabajando…</p>}
      {msg && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{msg}</p>}
      {done && <p className="whitespace-pre-wrap rounded-xl bg-green-50 p-3 text-sm text-green-800">{done}</p>}
      {rep && ctx && <>
        <div className="grid gap-3 sm:grid-cols-4">
          {[['Contratos', rows.length], ['Alumnas', new Set(rows.map(x => x.r.evoId)).size], ['Se van a importar', toImport.length], ['Ya los tienen', rows.filter(x => x.status === 'ya').length]].map(([l, v]) =>
            <div key={l} className="rounded-xl bg-white p-3 shadow-sm"><p className="text-xs text-slate-500">{l}</p><p className="text-xl font-semibold">{v}</p></div>)}
        </div>
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
          <p className="px-4 pt-3 text-sm font-semibold">1. ¿A qué plan de la app van las alumnas de cada uno de EVO?</p><p className="px-4 text-xs text-slate-500">Solo se sugiere cuando coinciden disciplina y horas. Si el plan todavía no existe, créalo primero en «Planes por disciplina» y vuelve a subir el archivo; mientras, esas alumnas no se importan.</p>
          <table className="mt-2 w-full text-sm"><thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">En EVO</th><th className="px-3 py-2 text-right">Alumnas</th><th className="px-3 py-2">Plan de la app</th><th className="px-3 py-2 text-right">Precio EVO más común</th></tr></thead>
            <tbody>{descs.map(([d, info]) => <tr key={d} className="border-t"><td className="px-3 py-1.5">{d}</td><td className="px-3 py-1.5 text-right">{info.n}</td>
              <td className="px-3 py-1.5"><select className={`${field} w-full ${!map[d] ? 'border-amber-300 bg-amber-50' : ''}`} value={map[d] ?? ''} onChange={e => setMap({ ...map, [d]: e.target.value })}>
                <option value={SKIP}>— elige el plan (o no importar) —</option>
                {ctx.plans.filter(p => p.kind !== 'familiar').sort((a, b) => a.discipline.localeCompare(b.discipline) || (a.hours_per_week ?? 0) - (b.hours_per_week ?? 0)).map(p =>
                  <option key={p.id} value={p.id}>{p.discipline} · {p.name}{p.price_cents != null ? ` · ${money(p.price_cents)}` : ''}{p.is_active ? '' : ' (inactivo)'}</option>)}</select></td>
              <td className="px-3 py-1.5 text-right">{money(modePrice(info.prices))}</td></tr>)}</tbody></table>
        </div>
        <div className="rounded-2xl bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 px-4 pt-3"><p className="flex-1 text-sm font-semibold">2. Revisa a cada alumna</p>
            <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-xs">{([['revisar', 'Solo lo que hay que revisar'], ['todas', 'Todas']] as const).map(([k, l]) =>
              <button key={k} onClick={() => setView(k)} className={`rounded-lg px-3 py-1 ${view === k ? 'bg-white font-semibold shadow-sm' : 'text-slate-600'}`}>{l}</button>)}</div></div>
          <div className="overflow-x-auto"><table className="mt-2 w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="px-2 py-2">Importar</th><th className="px-2 py-2">Alumna</th><th className="px-2 py-2">EVO</th><th className="px-2 py-2">Desde</th><th className="px-2 py-2">Plan · grupo</th><th className="px-2 py-2 text-right">Precio EVO</th><th className="px-2 py-2">Opciones</th><th className="px-2 py-2 text-right">Adeudo EVO</th></tr></thead>
            <tbody>{shown.map(x => <tr key={x.key} className={`border-t align-top ${x.c.on ? '' : 'text-slate-400'}`}>
              <td className="px-2 py-1.5"><input type="checkbox" disabled={!x.pid || x.has} checked={x.c.on && !!x.pid && !x.has} onChange={e => set(x.key, { on: e.target.checked })} /></td>
              <td className="px-2 py-1.5"><span className="font-medium">{x.st?.full_name ?? x.r.name}</span> <span className="text-xs text-slate-400">#{x.r.evoId}</span>
                <span className={`ml-1 rounded-full px-1.5 text-[10px] font-semibold ${badge[x.status][1]}`}>{badge[x.status][0]}</span>
                {x.old && <span className="block text-xs text-amber-700">Solo aparece en {ml(x.r.start.slice(0, 7))}; no está en {ml(rep.latestStart)} (abajo, en «dar de baja»)</span>}
                {x.st?.withdrawn_on && <span className="block text-xs text-amber-700">Dada de baja en la app el {x.st.withdrawn_on}</span>}</td>
              <td className="px-2 py-1.5 text-xs">{x.r.description}</td>
              <td className="px-2 py-1.5 text-xs">{ml(x.m.slice(0, 7))}</td>
              <td className="px-2 py-1.5 text-xs">{x.plan ? `${x.plan.discipline} · ${x.plan.name}` : 'sin plan elegido'}
                <span className={`block ${x.g ? 'text-slate-500' : 'text-amber-700'}`}>{x.g ? `${x.g.class_groups?.activity ?? 'grupo'} · días ${x.g.weekdays.map(d => 'DLMMJVS'[d]).join('')}` : 'sin grupo (se asigna después)'}</span>
                {x.others.length > 0 && <span className="block text-amber-700">Tiene en la app: {x.others.map(o => planName(o.plan_id)).join(', ')}</span>}</td>
              <td className="px-2 py-1.5 text-right text-xs">{money(x.r.totalCents)}<span className={`block ${pdTxt[x.pd][1]}`}>{x.plan ? `${pdTxt[x.pd][0]}${x.pd === 'distinto' && x.plan.price_cents != null ? ` (plan ${money(x.plan.price_cents)})` : ''}` : ''}</span></td>
              <td className="px-2 py-1.5 text-xs">
                {x.others.length > 0 && <label className="flex items-center gap-1"><input type="checkbox" checked={x.c.replace} onChange={e => set(x.key, { replace: e.target.checked })} />Reemplaza al que tiene</label>}
                <label className="flex items-center gap-1"><input type="checkbox" checked={x.c.beca} onChange={e => set(x.key, { beca: e.target.checked, special: false })} />Beca 100 %</label>
                {x.pd === 'distinto' && x.plan?.price_cents != null && x.r.totalCents < x.plan.price_cents && <label className="flex items-center gap-1"><input type="checkbox" checked={x.c.special} onChange={e => set(x.key, { special: e.target.checked, beca: false })} />Precio especial (−{money(x.plan.price_cents - x.r.totalCents)})</label>}</td>
              <td className={`px-2 py-1.5 text-right text-xs ${x.r.owedCents ? 'text-red-700' : 'text-slate-400'}`}>{x.r.owedCents ? money(x.r.owedCents) : '—'}</td>
            </tr>)}
              {!shown.length && <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-400">Nada que revisar: todo coincide. Cambia a «Todas» para verlas.</td></tr>}</tbody></table></div>
          {bajas.length > 0 && <div className="border-t px-4 py-3">
            <div className="flex flex-wrap items-center gap-2"><p className="flex-1 text-sm font-semibold">3. Ya no aparecen en {ml(rep.latestStart)}: dar de baja</p>
              <label className="text-xs">Motivo <select className={field} value={reason} onChange={e => setReason(e.target.value)}>{REASONS.filter(r => r !== 'Otro').map(r => <option key={r}>{r}</option>)}</select></label></div>
            <p className="text-xs text-slate-500">Se dan de baja con último mes {ml(prevM(rep.latestStart))}: sus planes terminan ese mes y ya no generan adeudo después. Queda en su historial; se pueden reactivar desde su ficha.</p>
            <div className="mt-2 divide-y divide-slate-100">{bajas.map(b => <label key={b.st.id} className="flex items-start gap-2 py-1.5 text-sm">
              <input type="checkbox" className="mt-1" checked={bajaOn(b.st.id, b.def)} onChange={e => setBajaCh({ ...bajaCh, [b.st.id]: e.target.checked })} />
              <span><b>{b.st.full_name}</b> <span className="text-xs text-slate-400">#{b.st.evo_id}</span><span className={`block text-xs ${b.def ? 'text-slate-500' : 'text-amber-700'}`}>{b.why}{b.def ? '' : ' — revisa: puede tener otro tipo de contrato en EVO'}</span></span></label>)}</div>
          </div>}
          <div className="flex flex-wrap items-center gap-3 border-t p-4">
            <button className="rounded-xl bg-brand px-4 py-2 text-sm text-white disabled:opacity-50" disabled={busy || (!toImport.length && !toWithdraw.length)} onClick={run}>Agregar {toImport.length} alumnas a sus planes{toWithdraw.length ? ` y dar de baja a ${toWithdraw.length}` : ''}</button>
            <p className="flex-1 text-xs text-slate-500">Cada plan empieza el mes en que inicia su periodo en EVO. El grupo y los días salen de la lista de alumnas de EVO que ya importaste. «Precio especial» registra la diferencia como descuento fijo; el pronto pago no hace falta, la app lo calcula sola.
              El adeudo de EVO es solo informativo: en la app lo que deben sale de los planes menos los pagos (importa también el historial de caja de EVO para que cuadre).</p>
          </div>
        </div>
      </>}
    </div>
  );
}
