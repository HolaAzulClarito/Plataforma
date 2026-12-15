-- Banners del inicio (decisión del 15/12/2026).
--   1. public.banners: imágenes a todo lo ancho del inicio que el equipo sube desde el administrador. Imagen de
--      escritorio obligatoria y versión para celular opcional, en Storage; aquí solo sus rutas. Orden y publicación.
--   2. Storage: bucket público "banners" (las imágenes van en la página de inicio), WebP, JPG o PNG de hasta 1.5 MB.
-- Solo kiron_api y service_role leen y escriben; la API publica los publicados. Idempotente.

-- 1. Tabla ------------------------------------------------------------------------------------------------------------
create table if not exists public.banners (
  id                 uuid        primary key default gen_random_uuid(),
  marca              text        not null references public.marcas (id),
  titulo             text        not null check (length(btrim(titulo)) between 1 and 160),
  enlace             text        check (length(enlace) <= 500 and (enlace ~ '^/[^/[:space:]][^[:space:]]*$' or enlace = '/' or enlace ~ '^https://[^[:space:]]+$')),
  imagen_ruta        text        not null check (imagen_ruta ~ '^[a-z]+/[a-z0-9-]+\.(jpg|png|webp)$'),
  imagen_movil_ruta  text        check (imagen_movil_ruta ~ '^[a-z]+/[a-z0-9-]+\.(jpg|png|webp)$'),
  ancho              integer     not null check (ancho between 100 and 6000),
  alto               integer     not null check (alto between 100 and 6000),
  orden              integer     not null default 0,
  publicado          boolean     not null default false,
  creado_en          timestamptz not null default now(),
  actualizado_en     timestamptz not null default now()
);
create index if not exists banners_marca_orden_idx on public.banners (marca, orden);

drop trigger if exists banners_actualizado_en on public.banners;
create trigger banners_actualizado_en
  before update on public.banners
  for each row execute function public.tr_actualizado_en();

alter table public.banners enable row level security;
revoke all on public.banners from public, anon, authenticated;
grant all on public.banners to service_role;
grant select, insert, update, delete on public.banners to kiron_api;
drop policy if exists kiron_api_lectura on public.banners;
create policy kiron_api_lectura on public.banners for select to kiron_api using (true);
drop policy if exists kiron_api_alta on public.banners;
create policy kiron_api_alta on public.banners for insert to kiron_api with check (true);
drop policy if exists kiron_api_edicion on public.banners;
create policy kiron_api_edicion on public.banners for update to kiron_api using (true) with check (true);
drop policy if exists kiron_api_borrado on public.banners;
create policy kiron_api_borrado on public.banners for delete to kiron_api using (true);

-- 2. Storage ----------------------------------------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('banners', 'banners', true, 1500000, array['image/webp', 'image/jpeg', 'image/png'])
    on conflict (id) do nothing;
  end if;
end;
$$;
