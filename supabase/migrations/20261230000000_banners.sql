-- Banners del inicio (decisión del 15/12/2026).
--   1. public.banner_imagenes: biblioteca de imágenes subidas para banners (Storage; aquí la ruta y su medida).
--   2. public.banners: banners del inicio. La imagen es una referencia a la biblioteca: "subida:<id>",
--      "webinar:<slug>" (flyer) o "curso:<slug>" (portada). Dos versiones, web y móvil (opcional), cada una con su
--      encuadre (ajuste, posición, zoom y fondo). Orden y publicación.
--   3. Storage: bucket público "banners" (las imágenes van en la página de inicio), WebP, JPG o PNG de hasta 1.5 MB.
-- Solo kiron_api y service_role leen y escriben; la API publica los publicados. Idempotente.

-- 1. Biblioteca -------------------------------------------------------------------------------------------------------
create table if not exists public.banner_imagenes (
  id         uuid        primary key default gen_random_uuid(),
  marca      text        not null references public.marcas (id),
  nombre     text        not null check (length(btrim(nombre)) between 1 and 160),
  ruta       text        not null unique check (ruta ~ '^[a-z]+/[a-z0-9-]+\.(jpg|png|webp)$'),
  ancho      integer     not null check (ancho between 100 and 8000),
  alto       integer     not null check (alto between 100 and 8000),
  creado_en  timestamptz not null default now()
);
create index if not exists banner_imagenes_marca_idx on public.banner_imagenes (marca, creado_en desc);

-- 2. Banners ----------------------------------------------------------------------------------------------------------
create table if not exists public.banners (
  id              uuid        primary key default gen_random_uuid(),
  marca           text        not null references public.marcas (id),
  titulo          text        not null check (length(btrim(titulo)) between 1 and 160),
  enlace          text        check (length(enlace) <= 500 and (enlace ~ '^/[^/[:space:]][^[:space:]]*$' or enlace = '/' or enlace ~ '^https://[^[:space:]]+$')),
  imagen          text        not null check (imagen ~ '^(subida:[0-9a-f-]{36}|webinar:[a-z0-9-]{1,120}|curso:[a-z0-9-]{1,160})$'),
  imagen_movil    text        check (imagen_movil ~ '^(subida:[0-9a-f-]{36}|webinar:[a-z0-9-]{1,120}|curso:[a-z0-9-]{1,160})$'),
  ajuste          text        not null default 'rellenar' check (ajuste in ('completa', 'rellenar')),
  pos_x           smallint    not null default 50 check (pos_x between 0 and 100),
  pos_y           smallint    not null default 50 check (pos_y between 0 and 100),
  zoom            smallint    not null default 100 check (zoom between 100 and 300),
  fondo           text        not null default '#ffffff' check (fondo ~ '^#[0-9a-f]{6}$'),
  movil_ajuste    text        not null default 'rellenar' check (movil_ajuste in ('completa', 'rellenar')),
  movil_pos_x     smallint    not null default 50 check (movil_pos_x between 0 and 100),
  movil_pos_y     smallint    not null default 50 check (movil_pos_y between 0 and 100),
  movil_zoom      smallint    not null default 100 check (movil_zoom between 100 and 300),
  movil_fondo     text        not null default '#ffffff' check (movil_fondo ~ '^#[0-9a-f]{6}$'),
  orden           integer     not null default 0,
  publicado       boolean     not null default false,
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now()
);
create index if not exists banners_marca_orden_idx on public.banners (marca, orden);

drop trigger if exists banners_actualizado_en on public.banners;
create trigger banners_actualizado_en
  before update on public.banners
  for each row execute function public.tr_actualizado_en();

alter table public.banner_imagenes enable row level security;
alter table public.banners enable row level security;
revoke all on public.banner_imagenes, public.banners from public, anon, authenticated;
grant all on public.banner_imagenes, public.banners to service_role;
grant select, insert, update, delete on public.banner_imagenes, public.banners to kiron_api;

drop policy if exists kiron_api_lectura on public.banner_imagenes;
create policy kiron_api_lectura on public.banner_imagenes for select to kiron_api using (true);
drop policy if exists kiron_api_alta on public.banner_imagenes;
create policy kiron_api_alta on public.banner_imagenes for insert to kiron_api with check (true);
drop policy if exists kiron_api_borrado on public.banner_imagenes;
create policy kiron_api_borrado on public.banner_imagenes for delete to kiron_api using (true);

drop policy if exists kiron_api_lectura on public.banners;
create policy kiron_api_lectura on public.banners for select to kiron_api using (true);
drop policy if exists kiron_api_alta on public.banners;
create policy kiron_api_alta on public.banners for insert to kiron_api with check (true);
drop policy if exists kiron_api_edicion on public.banners;
create policy kiron_api_edicion on public.banners for update to kiron_api using (true) with check (true);
drop policy if exists kiron_api_borrado on public.banners;
create policy kiron_api_borrado on public.banners for delete to kiron_api using (true);

-- 3. Storage ----------------------------------------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('banners', 'banners', true, 1500000, array['image/webp', 'image/jpeg', 'image/png'])
    on conflict (id) do nothing;
  end if;
end;
$$;
