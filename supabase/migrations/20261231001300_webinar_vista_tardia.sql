-- Vista medida de la grabación para el registro tardío (decisión del 23/12/2026).
--   1. public.webinar_registros.tardio: el registro se hizo con el webinar ya concluido (desde Webinars anteriores). Los
--      registros que ya existen quedan en false y siguen con la regla del 08/12/2026 (constancia a todo registrado).
--   2. public.webinar_vistas: avance de la grabación por cuenta y webinar, que reporta el reproductor de YouTube. tramos =
--      segundos distintos vistos [inicio, fin); segundos = su suma; duracion = segundos del video (se fija con el primer
--      aviso). La API fusiona los tramos y limita lo nuevo al tiempo real entre avisos (packages/shared/src/webinar-vista.ts).
--      Es dato personal (LFPDPPP): borrar la cuenta borra su avance (on delete cascade).
--   3. emitir_constancias_webinar: el registro tardío emite la constancia solo con el 85 % de la grabación visto
--      (VISTA_MINIMA_WEBINAR). El resto de la función no cambia (20261223000000_plantillas_constancia.sql).
-- Idempotente.

-- 1. Registro tardío ---------------------------------------------------------------------------------------------------
alter table public.webinar_registros add column if not exists tardio boolean not null default false;

-- 2. Avance de la grabación --------------------------------------------------------------------------------------------
create table if not exists public.webinar_vistas (
  webinar_id     uuid        not null references public.webinars (id) on delete cascade,
  cuenta_id      uuid        not null references auth.users (id) on delete cascade,
  tramos         jsonb       not null default '[]'::jsonb check (jsonb_typeof(tramos) = 'array'),
  segundos       integer     not null default 0 check (segundos >= 0),
  duracion       integer     not null check (duracion between 60 and 21600),
  ultimo_aviso   timestamptz not null default now(),
  creada_en      timestamptz not null default now(),
  primary key (webinar_id, cuenta_id),
  constraint webinar_vistas_segundos_duracion_check check (segundos <= duracion)
);

alter table public.webinar_vistas enable row level security;
revoke all on public.webinar_vistas from public, anon, authenticated;
grant all on public.webinar_vistas to service_role;
grant select, insert, update on public.webinar_vistas to kiron_api;
drop policy if exists kiron_api_lectura on public.webinar_vistas;
create policy kiron_api_lectura on public.webinar_vistas for select to kiron_api using (true);
drop policy if exists kiron_api_alta on public.webinar_vistas;
create policy kiron_api_alta on public.webinar_vistas for insert to kiron_api with check (true);
drop policy if exists kiron_api_edicion on public.webinar_vistas;
create policy kiron_api_edicion on public.webinar_vistas for update to kiron_api using (true) with check (true);

-- 3. Emisión -----------------------------------------------------------------------------------------------------------
create or replace function public.emitir_constancias_webinar(p_marca text, p_cuenta uuid, p_ahora timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nuevas integer;
begin
  if p_marca is null or p_cuenta is null or p_ahora is null then
    return 0;
  end if;
  insert into public.constancias (folio, cuenta_id, marca, tipo, ref, titulo, fecha, origen, plantilla)
  select 'KI-' || to_char(p_ahora at time zone 'America/Mexico_City', 'YYYY') || '-'
           || lpad(nextval('public.constancias_folio_seq')::text, 6, '0'),
         r.cuenta_id, w.marca, 'webinar', w.slug, w.titulo, (w.inicio at time zone 'America/Mexico_City')::date, 'webinar',
         w.plantilla_constancia
    from public.webinar_registros r
    join public.webinars w on w.id = r.webinar_id
   where r.cuenta_id = p_cuenta
     and w.marca = p_marca
     -- Día siguiente al webinar (en el centro de México), 8:00 a.m.
     and p_ahora >= ((((w.inicio at time zone 'America/Mexico_City')::date + 1) + time '08:00') at time zone 'America/Mexico_City')
     -- Registro tardío: 85 % de la grabación visto (VISTA_MINIMA_WEBINAR).
     and (not r.tardio or exists (
       select 1 from public.webinar_vistas v
        where v.webinar_id = r.webinar_id and v.cuenta_id = r.cuenta_id and v.segundos * 100 >= v.duracion * 85))
     and not exists (
       select 1 from public.constancias c
        where c.marca = w.marca and c.cuenta_id = r.cuenta_id and c.tipo = 'webinar' and c.ref = w.slug and c.origen <> 'migrada')
   order by w.inicio
  on conflict do nothing;
  get diagnostics v_nuevas = row_count;
  return v_nuevas;
end;
$$;

revoke all on function public.emitir_constancias_webinar(text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.emitir_constancias_webinar(text, uuid, timestamptz) to kiron_api;
