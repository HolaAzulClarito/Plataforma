-- Webinars en Supabase (fases 1 y 2 del plan de webinars, 08/12/2026). Hasta ahora vivían en la memoria de la API y se
-- perdían en cada reinicio. Solo los usa la API con AUTH_MODE=supabase; el modo demo sigue en memoria (ADR-003).
--   1. public.webinars: uno por marca y dirección (slug). El horario se guarda en UTC (inicio); la API lo captura y lo
--      muestra en la hora del centro de México (UTC-6 fijo). De YouTube solo se guarda el ID del video, nunca un enlace
--      ni código de inserción. El flyer vive en Storage (bucket webinars) y aquí solo su ruta.
--   2. public.webinar_registros: médicos registrados. Borrar la cuenta deja el registro sin cuenta (on delete set null,
--      misma regla que H-024: se conserva el conteo, se pierde a quién pertenecía). Un webinar con registros no se puede
--      borrar (on delete restrict): se despublica.
--   3. kiron_api: lee y escribe webinars; lee y da de alta registros. Sin TRUNCATE. RLS con política por operación.
--   4. Storage: bucket público "webinars" (el flyer es público: va en la landing y en los correos), JPG, PNG o WebP de
--      hasta 2 MB. La API valida el tipo por la firma del archivo, no por la extensión. Pendiente: recodificar el flyer
--      (quita metadatos como la ubicación EXIF). Solo si el proyecto tiene Storage (en las pruebas con PGlite no).
-- La asistencia, las preguntas al ponente y Cloudflare Stream llegan en fases siguientes.

-- 1. Webinars ---------------------------------------------------------------------------------------------------------
create table if not exists public.webinars (
  id              uuid        primary key default gen_random_uuid(),
  marca           text        not null references public.marcas (id),
  slug            text        not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60 and slug <> 'proximo'),
  titulo          text        not null check (length(btrim(titulo)) between 1 and 120),
  titulo_en       text        not null check (length(btrim(titulo_en)) between 1 and 120),
  -- En los dos idiomas o en ninguno.
  subtitulo       text        check (length(subtitulo) between 1 and 160),
  subtitulo_en    text        check (length(subtitulo_en) between 1 and 160),
  grado           text        not null check (grado in ('MVZ', 'Dr.', 'Dra.', 'M. en C.', 'Esp.')),
  ponente         text        not null check (length(btrim(ponente)) between 1 and 120),
  inicio          timestamptz not null,
  duracion        integer     not null check (duracion in (60, 90, 120)),
  -- Minutos en vivo para contar asistencia: de 1 a la duración.
  umbral          integer     not null,
  modo            text        not null check (modo in ('cloudflare', 'youtube')),
  youtube_id      text        check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  grabacion_id    text        check (grabacion_id ~ '^[A-Za-z0-9_-]{11}$'),
  flyer_ruta      text        check (flyer_ruta ~ '^[a-z]+/[a-z0-9-]+\.(jpg|png|webp)$'),
  publicado       boolean     not null default false,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  constraint webinars_marca_slug_key unique (marca, slug),
  constraint webinars_subtitulos_check check ((subtitulo is null) = (subtitulo_en is null)),
  constraint webinars_umbral_check check (umbral between 1 and duracion),
  constraint webinars_youtube_check check (modo <> 'youtube' or youtube_id is not null)
);
create index if not exists webinars_marca_inicio_idx on public.webinars (marca, inicio);

-- 2. Registros --------------------------------------------------------------------------------------------------------
create table if not exists public.webinar_registros (
  id             bigint      generated always as identity primary key,
  webinar_id     uuid        not null references public.webinars (id) on delete restrict,
  -- Null = la cuenta se eliminó (H-024).
  cuenta_id      uuid        references auth.users (id) on delete set null,
  registrado_en  timestamptz not null default now(),
  constraint webinar_registros_webinar_cuenta_key unique (webinar_id, cuenta_id)
);
create index if not exists webinar_registros_cuenta_idx on public.webinar_registros (cuenta_id);

-- actualizado_en automático (mismo criterio que perfiles).
create or replace function public.tr_actualizado_en()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;
revoke all on function public.tr_actualizado_en() from public, anon, authenticated;
drop trigger if exists webinars_actualizado_en on public.webinars;
create trigger webinars_actualizado_en
  before update on public.webinars
  for each row execute function public.tr_actualizado_en();

-- 3. Permisos ---------------------------------------------------------------------------------------------------------
alter table public.webinars          enable row level security;
alter table public.webinar_registros enable row level security;
revoke all on public.webinars, public.webinar_registros from public, anon, authenticated;
grant all on public.webinars, public.webinar_registros to service_role;

grant select, insert, update, delete on public.webinars to kiron_api;
grant select, insert on public.webinar_registros to kiron_api;

drop policy if exists kiron_api_lectura on public.webinars;
create policy kiron_api_lectura on public.webinars for select to kiron_api using (true);
drop policy if exists kiron_api_alta on public.webinars;
create policy kiron_api_alta on public.webinars for insert to kiron_api with check (true);
drop policy if exists kiron_api_edicion on public.webinars;
create policy kiron_api_edicion on public.webinars for update to kiron_api using (true) with check (true);
drop policy if exists kiron_api_borrado on public.webinars;
create policy kiron_api_borrado on public.webinars for delete to kiron_api using (true);

drop policy if exists kiron_api_lectura on public.webinar_registros;
create policy kiron_api_lectura on public.webinar_registros for select to kiron_api using (true);
drop policy if exists kiron_api_alta on public.webinar_registros;
create policy kiron_api_alta on public.webinar_registros for insert to kiron_api with check (true);

-- 4. Storage ----------------------------------------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('webinars', 'webinars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do nothing;
  end if;
end;
$$;
