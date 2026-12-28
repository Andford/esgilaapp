-- =====================================================================
-- 0078  Días festivos: no se toma asistencia
--   Un día es «sin clases» en una sucursal si hay en su calendario un evento de tipo festivo
--   (no cancelado) o un día inhábil para todo el personal. Ese día no se puede registrar:
--   pase de lista de alumnas, asistencia/uniforme de coaches, calentamiento ni indicadores.
--   Sí se permite corregir o quitar algo que ya se había registrado antes de marcar el festivo.
-- =====================================================================
create or replace function app.holiday_title(p_company uuid, p_day date) returns text
language sql stable security definer set search_path = public, app as $$
  select coalesce(
    (select title from public.calendar_events where company_id = p_company and kind = 'festivo' and cancelled_at is null
       and p_day between date and coalesce(end_date, date) order by created_at limit 1),
    (select title from public.day_offs where company_id = p_company and kind = 'inhabil' and all_employees and cancelled_at is null
       and p_day between date_from and date_to order by created_at limit 1));
$$;

create or replace function app.no_attendance_on_holiday() returns trigger language plpgsql security definer set search_path = public, app as $$
declare t text; prior boolean;
begin
  t := app.holiday_title(new.company_id, new.date);
  if t is null then return new; end if;
  if tg_table_name = 'student_attendance' then
    if new.annulled then return new; end if;   -- quitar un registro siempre se puede
    select exists (select 1 from public.student_attendance where student_id = new.student_id and class_id = new.class_id and date = new.date) into prior;
  elsif tg_table_name = 'staff_attendance' then
    select exists (select 1 from public.staff_attendance where employee_id = new.employee_id and date = new.date) into prior;
  elsif tg_table_name = 'warmup_marks' then
    select exists (select 1 from public.warmup_marks where employee_id = new.employee_id and date = new.date) into prior;
  else
    select exists (select 1 from public.indicator_marks where employee_id = new.employee_id and indicator_id = new.indicator_id and date = new.date) into prior;
  end if;
  if prior then return new; end if;   -- corrección de algo registrado antes de poner el festivo
  raise exception 'Es día festivo (%): no hay clases y no se toma asistencia', t;
end $$;

drop trigger if exists trg_holiday_student_att on public.student_attendance;
create trigger trg_holiday_student_att before insert on public.student_attendance for each row execute function app.no_attendance_on_holiday();
drop trigger if exists trg_holiday_staff_att on public.staff_attendance;
create trigger trg_holiday_staff_att before insert on public.staff_attendance for each row execute function app.no_attendance_on_holiday();
drop trigger if exists trg_holiday_warmup on public.warmup_marks;
create trigger trg_holiday_warmup before insert on public.warmup_marks for each row execute function app.no_attendance_on_holiday();
drop trigger if exists trg_holiday_indicator on public.indicator_marks;
create trigger trg_holiday_indicator before insert on public.indicator_marks for each row execute function app.no_attendance_on_holiday();
notify pgrst, 'reload schema';
