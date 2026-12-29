-- =====================================================================
-- 0079  Importar los planes vigentes de EVO (reporte «Mensual recurrente - cobro manual»).
--   import_evo_plans(company, rows): por cada contrato crea el plan de la alumna desde el mes de inicio,
--   con su grupo y días si se conocen, beca o precio especial si se pidió, y recuerda qué plan es cada
--   descripción de EVO. Corre con los permisos de quien importa (RLS): hace falta Planes y precios → Editar.
--   Repetible: si la alumna ya tiene ese plan en ese mes, no lo duplica.
--   p_rows: [{evo_id, name, description, start_month 'yyyy-mm-01', plan_id, class_id|null, weekdays [..],
--             beca bool, discount_cents int, replace bool, create_student bool}]
-- =====================================================================
create or replace function public.import_evo_plans(p_company uuid, p_rows jsonb) returns jsonb
language plpgsql security invoker set search_path = public, app as $$
declare r jsonb; st uuid; m date; pl uuid; sub uuid; old record; first_old uuid;
        n_created int := 0; n_skipped int := 0; n_students int := 0; n_replaced int := 0; errs text[] := '{}';
begin
  if not app.has_perm('billing', 'edit', p_company) then raise exception 'Necesitas permiso de Planes y precios → Editar'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      m := (r->>'start_month')::date; pl := (r->>'plan_id')::uuid;
      if pl is null then raise exception 'sin plan'; end if;
      select id into st from public.students where company_id = p_company and evo_id = r->>'evo_id';
      if st is null then
        if not coalesce((r->>'create_student')::boolean, false) then raise exception 'no está en la lista de alumnas'; end if;
        insert into public.students (company_id, full_name, evo_id) values (p_company, r->>'name', r->>'evo_id') returning id into st;
        n_students := n_students + 1;
      end if;
      if exists (select 1 from public.subscriptions where student_id = st and plan_id = pl and cancelled_at is null
                 and start_month <= m and (end_month is null or end_month >= m)) then
        n_skipped := n_skipped + 1; continue;
      end if;
      first_old := null;
      if coalesce((r->>'replace')::boolean, false) then
        for old in select id, start_month from public.subscriptions where student_id = st and plan_id <> pl and cancelled_at is null
                   and start_month <= m and (end_month is null or end_month >= m) loop
          -- el anterior cubre hasta el mes previo; si empezó ese mismo mes, convive ese mes (se cobra la diferencia)
          update public.subscriptions set end_month = case when old.start_month < m then (m - interval '1 month')::date else m end where id = old.id;
          first_old := coalesce(first_old, old.id); n_replaced := n_replaced + 1;
        end loop;
      end if;
      insert into public.subscriptions (company_id, plan_id, student_id, start_month, replaces_id, note)
        values (p_company, pl, st, m, first_old, 'Importado de EVO: ' || coalesce(r->>'description', '')) returning id into sub;
      insert into public.subscription_members (subscription_id, student_id, class_id, weekdays)
        values (sub, st, nullif(r->>'class_id', '')::uuid, coalesce(array(select jsonb_array_elements_text(r->'weekdays')::smallint), '{}'));
      if coalesce((r->>'beca')::boolean, false) then
        insert into public.subscription_adjustments (subscription_id, kind, label, mode, value, from_month) values (sub, 'beca', 'Beca (de EVO)', 'pct', 10000, m);
      elsif coalesce((r->>'discount_cents')::bigint, 0) > 0 then
        insert into public.subscription_adjustments (subscription_id, kind, label, mode, value, from_month) values (sub, 'descuento', 'Precio especial (de EVO)', 'monto', (r->>'discount_cents')::bigint, m);
      end if;
      n_created := n_created + 1;
    exception when others then
      errs := errs || format('%s (%s): %s', coalesce(r->>'name', '?'), coalesce(r->>'description', ''), sqlerrm);
    end;
  end loop;
  -- recordar qué plan es cada descripción de EVO (si quien importa puede configurar)
  begin
    insert into public.evo_concepts (company_id, description, target, plan_id)
      select distinct on (lower(r2->>'description')) p_company, r2->>'description', 'plan', (r2->>'plan_id')::uuid
      from jsonb_array_elements(p_rows) r2 where r2->>'plan_id' is not null
      on conflict (company_id, description) do update set target = 'plan', plan_id = excluded.plan_id, updated_at = now();
  exception when others then null;
  end;
  return jsonb_build_object('created', n_created, 'skipped', n_skipped, 'students', n_students, 'replaced', n_replaced, 'errors', to_jsonb(errs));
end $$;
grant execute on function public.import_evo_plans(uuid, jsonb) to authenticated;
notify pgrst, 'reload schema';
