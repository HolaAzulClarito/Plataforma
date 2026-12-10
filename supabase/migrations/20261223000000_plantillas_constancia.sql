-- Diseños originales de las constancias de Kirón (decisión del 10/12/2026): las constancias se dibujan sobre el diseño
-- con el que se emitieron en WordPress, con el nombre del titular en su espacio.
--   1. public.plantillas_constancia: un diseño por (marca, clave). Imagen en Storage y la caja del nombre: centro (x, y)
--      y ancho en % de la imagen, tamaño de letra en unidades de una hoja de 880 de ancho (la del builder de Tutor),
--      peso y color. Claves: tutor_cb_<id> (cursos, la misma que trae constancias.plantilla) y webinar_<id de WordPress>.
--      La lee kiron_api; la escriben los scripts de migración (service_role).
--   2. Bucket público "constancias": solo diseños, sin datos personales (el nombre se dibuja al abrir la constancia).
--   3. public.webinars.plantilla_constancia: diseño de las constancias de ese webinar. emitir_constancias_webinar lo copia
--      a la constancia al emitirla (misma firma y permisos). Sin diseño, la constancia usa el diseño por defecto.
-- Idempotente.

-- 1. Plantillas ------------------------------------------------------------------------------------------------------
create table if not exists public.plantillas_constancia (
  marca         text         not null references public.marcas (id),
  clave         text         not null check (clave ~ '^[a-z0-9_]{1,60}$'),
  nombre        text         not null check (length(btrim(nombre)) between 1 and 200),
  tipo          text         not null check (tipo in ('curso', 'webinar')),
  imagen_ruta   text         not null check (imagen_ruta ~ '^[a-z]+/[a-z0-9_-]+\.(jpg|png|webp)$'),
  ancho         integer      not null check (ancho between 100 and 5000),
  alto          integer      not null check (alto between 100 and 5000),
  nombre_x      numeric(5,2) not null check (nombre_x between 0 and 100),
  nombre_y      numeric(5,2) not null check (nombre_y between 0 and 100),
  nombre_ancho  numeric(5,2) not null check (nombre_ancho > 0 and nombre_ancho <= 100),
  nombre_tam    numeric(5,1) not null check (nombre_tam between 4 and 120),
  nombre_peso   integer      not null default 700 check (nombre_peso between 100 and 900),
  nombre_color  text         not null default '#1d1d1b' check (nombre_color ~ '^#[0-9a-f]{6}$'),
  creada_en     timestamptz  not null default now(),
  primary key (marca, clave)
);

alter table public.plantillas_constancia enable row level security;
revoke all on public.plantillas_constancia from public, anon, authenticated;
grant all on public.plantillas_constancia to service_role;
grant select on public.plantillas_constancia to kiron_api;
drop policy if exists kiron_api_lectura on public.plantillas_constancia;
create policy kiron_api_lectura on public.plantillas_constancia for select to kiron_api using (true);

-- 2. Storage ---------------------------------------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('constancias', 'constancias', true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
  end if;
end;
$$;

-- 3. Diseño por webinar y emisión ------------------------------------------------------------------------------------
alter table public.webinars add column if not exists plantilla_constancia text
  check (plantilla_constancia ~ '^[a-z0-9_]{1,60}$');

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
