-- Fase 1 de ADR-007 (propuesto): catálogo y red comercial, hoy de solo lectura en la API.
-- Fuente de los datos: apps/api/src/data/real/*.json (scripts/supabase-seed.mjs genera supabase/seed.sql).
-- La API se conecta directo a Postgres con un rol de servidor. RLS queda activo y SIN políticas: la llave anon de
-- Supabase (PostgREST) no puede leer ni escribir estas tablas. Si algún día el front lee directo de Supabase,
-- se agregan políticas explícitas de solo lectura.

create table if not exists public.categorias (
  nombre      text primary key,
  orden       integer not null default 0
);

create table if not exists public.productos (
  slug         text primary key,
  nombre       text not null,
  categoria    text not null references public.categorias (nombre) on update cascade,
  imagen       text not null,
  es_nuevo     boolean not null default false,
  destacado    boolean not null default false,
  -- Ficha estructurada (solo algunos productos la tienen).
  activo       text,
  forma        text,
  especies     text[],
  presentacion text,
  via          text,
  registro     text,
  descripcion  text,
  indicaciones text[],
  relacionados text[],
  orden        integer not null default 0,
  creado_en    timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index if not exists productos_categoria_idx on public.productos (categoria);

create table if not exists public.paises (
  nombre  text primary key,
  estado  text not null check (estado in ('activo', 'proximamente')),
  orden   integer not null default 0
);

create table if not exists public.zonas_representacion (
  id      integer generated always as identity primary key,
  zona    text not null unique,
  estados text not null,
  orden   integer not null default 0
);

-- Datos públicos en kironmexico.com (ADR-003). zona_id nulo = representante nacional.
create table if not exists public.representantes (
  id       integer generated always as identity primary key,
  zona_id  integer references public.zonas_representacion (id) on delete cascade,
  nombre   text not null,
  puesto   text not null,
  usuario  text not null,
  telefono text not null,
  orden    integer not null default 0
);
create index if not exists representantes_zona_idx on public.representantes (zona_id);

create table if not exists public.videos (
  youtube_id text primary key,
  titulo     text not null,
  etiqueta   text,
  orden      integer not null default 0
);

alter table public.categorias            enable row level security;
alter table public.productos             enable row level security;
alter table public.paises                enable row level security;
alter table public.zonas_representacion  enable row level security;
alter table public.representantes        enable row level security;
alter table public.videos                enable row level security;
