-- Cursos completos importados de Tutor LMS (módulos, lecciones con Bunny Stream, adjuntos en Storage y examen final).
-- La fuente de verdad de las columnas para Drizzle está en apps/api/src/db/schema.ts.

create table if not exists public.academia_cursos (
  id              text        primary key,
  marca           text        not null references public.marcas (id),
  wp_id           bigint,
  slug            text        not null,
  titulo          text        not null,
  titulo_en       text        not null default '',
  tipo            text        not null check (tipo in ('Curso', 'Diplomado')),
  categoria       text        not null,
  instructor      text        not null default '',
  nivel           text        not null default '',
  precio_regular  integer     not null default 0,
  precio          integer     not null default 0,
  estado          text        not null check (estado in ('publicado', 'borrador', 'programado', 'privado', 'papelera')),
  fecha           text        not null,
  fecha_prog      text        not null default '',
  descripcion     text        not null default '',
  portada         text,
  modulos         jsonb       not null default '[]'::jsonb,
  examen          jsonb       not null,
  rating          double precision not null default 0,
  reviews         integer     not null default 0,
  tone            text        not null default 'a',
  creado_en       timestamptz not null default now(),
  actualizado_en  timestamptz not null default now(),
  constraint academia_cursos_marca_slug_key unique (marca, slug)
);

create index if not exists academia_cursos_marca_estado_idx on public.academia_cursos (marca, estado);

drop trigger if exists academia_cursos_actualizado_en on public.academia_cursos;
create trigger academia_cursos_actualizado_en
  before update on public.academia_cursos
  for each row execute function public.tr_actualizado_en();

alter table public.academia_cursos enable row level security;

revoke all on public.academia_cursos from anon, authenticated;
grant select, insert, update, delete on public.academia_cursos to kiron_api;

create policy academia_cursos_select on public.academia_cursos for select to kiron_api using (true);
create policy academia_cursos_insert on public.academia_cursos for insert to kiron_api with check (true);
create policy academia_cursos_update on public.academia_cursos for update to kiron_api using (true) with check (true);
create policy academia_cursos_delete on public.academia_cursos for delete to kiron_api using (true);
