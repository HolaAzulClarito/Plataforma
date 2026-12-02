-- Origen: paquete Kiron_Migracion_WordPress_v1_24-11-2026, archivo 20261125000000_migracion_legado.sql. Se renombró para
-- quedar después de 20261201000000_catalogo.sql y de 20261202000000_marcas.sql, de la que depende (plan de migración, 1.2).
-- Cambios contra el paquete (ADR-008, aprobado el 02/12/2026):
--   1. legado_hashes_por_email y legado_marcar_migrado se crean en el esquema legado, no en public (plan 1.3).
--   2. Se agrega legado.mapa_cursos al final.
-- El resto es idéntico al paquete.

-- Migración de WordPress (Kirón primero; después Pet's Pharma y Vets Pharma).
-- Esquema "legado": copia fiel de la exportación de WordPress, solo para el servidor.
-- Ningún rol de la API (anon, authenticated) puede leerlo. Los módulos de la plataforma
-- toman de aquí lo que necesitan y lo pasan al modelo propio (USUARIO, CURSO, CONSTANCIA, ...).
-- Azul Clarito, 25/11/2026.

create schema if not exists legado;
revoke all on schema legado from public, anon, authenticated;
grant usage on schema legado to service_role;
alter default privileges in schema legado revoke all on tables from public, anon, authenticated;
alter default privileges in schema legado grant all on tables to service_role;

-- Cuentas de WordPress. Una fila por usuario y marca de origen.
create table legado.usuarios (
  marca              text        not null references public.marcas (id),
  wp_id              bigint      not null,
  email              text        not null,
  user_login         text,
  nombre_a_mostrar   text,
  nombre             text,
  apellidos          text,
  telefono           text,
  whatsapp           text,
  ciudad             text,
  estado             text,
  pais               text,
  como_nos_conocio   text,
  roles_wp           text,
  perfil_sugerido    text        not null default 'medico',
  registrado_en      timestamptz,
  foto_url           text,
  instructor_cargo   text,
  instructor_bio     text,
  campos_registro    jsonb,
  cuenta_id          uuid        references auth.users (id) on delete set null,
  importado_en       timestamptz not null default now(),
  primary key (marca, wp_id)
);
create unique index usuarios_marca_email_idx on legado.usuarios (marca, lower(email));
create index usuarios_email_idx on legado.usuarios (lower(email));
create index usuarios_cuenta_idx on legado.usuarios (cuenta_id);

-- Hash de contraseña de WordPress, por marca: una misma persona puede tener cuenta en las tres
-- con contraseñas distintas. Se valida en el primer inicio de sesión y se marca como migrado.
create table legado.password_legado (
  marca             text        not null references public.marcas (id),
  wp_id             bigint      not null,
  email             text        not null,
  formato           text        not null check (formato in ('wp_bcrypt', 'phpass', 'bcrypt', 'md5', 'otro')),
  hash              text        not null,
  migrado_en        timestamptz,
  primary key (marca, wp_id),
  foreign key (marca, wp_id) references legado.usuarios (marca, wp_id) on delete cascade
);
create index password_legado_email_idx on legado.password_legado (lower(email)) where migrado_en is null;

create table legado.cursos (
  marca                 text   not null references public.marcas (id),
  wp_id                 bigint not null,
  slug                  text,
  titulo                text,
  estado                text,
  creado_en             timestamptz,
  tipo_precio           text,
  plantilla_certificado text,
  instructor_wp_id      bigint,
  url_actual            text,
  contenido             jsonb  not null, -- curso completo: módulos, lecciones, exámenes y preguntas
  primary key (marca, wp_id)
);

create table legado.inscripciones (
  marca          text   not null references public.marcas (id),
  wp_id          bigint not null,
  usuario_wp_id  bigint,
  curso_wp_id    bigint,
  estado         text,
  inscrito_en    timestamptz,
  primary key (marca, wp_id)
);
create index inscripciones_usuario_idx on legado.inscripciones (marca, usuario_wp_id);

create table legado.avance_lecciones (
  marca          text   not null references public.marcas (id),
  usuario_wp_id  bigint not null,
  leccion_wp_id  bigint not null,
  curso_wp_id    bigint,
  completada_en  timestamptz,
  primary key (marca, usuario_wp_id, leccion_wp_id)
);

-- Intentos y respuestas de examen: se guardan completos porque Tutor cambia columnas entre versiones.
create table legado.intentos_examen (
  marca       text   not null references public.marcas (id),
  attempt_id  bigint not null,
  user_id     bigint,
  datos       jsonb  not null,
  primary key (marca, attempt_id)
);
create table legado.respuestas_examen (
  marca              text   not null references public.marcas (id),
  attempt_answer_id  bigint not null,
  user_id            bigint,
  datos              jsonb  not null,
  primary key (marca, attempt_answer_id)
);

-- Constancias de curso emitidas por Tutor. El folio es el cert_hash original y se conserva.
create table legado.constancias_cursos (
  marca                    text   not null references public.marcas (id),
  folio                    text   not null,
  usuario_wp_id            bigint,
  curso_wp_id              bigint,
  emitida_en               timestamptz,
  nombre_titular           text,
  plantilla_wp             text,
  url_verificacion_actual  text,
  primary key (marca, folio)
);
create index constancias_cursos_usuario_idx on legado.constancias_cursos (marca, usuario_wp_id);

create table legado.plantillas_certificado (
  marca        text   not null references public.marcas (id),
  clave        text   not null,
  wp_id        bigint,
  titulo       text,
  estado       text,
  orientacion  text,
  diseno       jsonb,
  imagenes     jsonb,
  primary key (marca, clave)
);

create table legado.webinars (
  marca                 text   not null references public.marcas (id),
  wp_id                 bigint not null,
  slug                  text,
  titulo                text,
  estado                text,
  inicio                timestamptz,
  fin                   timestamptz,
  zona_horaria          text,
  url_actual            text,
  imagen_url            text,
  plantilla_constancia  text,
  registros             integer,
  descripcion_html      text,
  primary key (marca, wp_id)
);

-- Registros a webinars. En WordPress la constancia se genera con estos registros (no hay archivo).
create table legado.registros_webinar (
  marca                 text    not null references public.marcas (id),
  wp_id                 bigint  not null,
  webinar_wp_id         bigint,
  usuario_wp_id         bigint,
  usuario_por           text,
  email                 text,
  nombre                text,
  apellidos             text,
  telefono              text,
  estado                text,
  registrado_en         timestamptz,
  campos_extra          jsonb,
  tiene_constancia_hoy  boolean not null default false,
  primary key (marca, wp_id)
);
create index registros_webinar_usuario_idx on legado.registros_webinar (marca, usuario_wp_id);

create table legado.calificaciones_curso (
  marca          text   not null references public.marcas (id),
  wp_id          bigint not null,
  usuario_wp_id  bigint,
  curso_wp_id    bigint,
  estrellas      numeric,
  comentario     text,
  creada_en      timestamptz,
  primary key (marca, wp_id)
);

create table legado.redirecciones (
  marca             text not null references public.marcas (id),
  ruta_actual       text not null,
  tipo              text,
  wp_id             bigint,
  slug              text,
  destino_sugerido  text,
  nota              text,
  destino_final     text, -- lo llena el equipo después de revisar; solo estas se publican
  primary key (marca, ruta_actual)
);

-- Conciliación: totales de WordPress contra lo exportado y lo cargado.
create table legado.conciliacion (
  marca             text not null references public.marcas (id),
  entidad           text not null,
  total_wordpress   integer,
  filas_exportadas  integer,
  filas_cargadas    integer,
  cargado_en        timestamptz not null default now(),
  primary key (marca, entidad)
);

-- Constancias anteriores listas para pasar al modelo CONSTANCIA.
-- Curso: conserva el folio de Tutor. Webinar: no tiene folio en WordPress; la plataforma asigna uno nuevo.
create view legado.constancias_unificadas as
select c.marca,
       'curso'::text           as origen,
       c.folio                 as folio_original,
       c.usuario_wp_id,
       c.curso_wp_id           as origen_wp_id,
       cu.titulo               as titulo,
       c.emitida_en,
       c.nombre_titular,
       c.plantilla_wp          as plantilla
  from legado.constancias_cursos c
  left join legado.cursos cu on cu.marca = c.marca and cu.wp_id = c.curso_wp_id
union all
select r.marca,
       'webinar'::text,
       null,
       r.usuario_wp_id,
       r.webinar_wp_id,
       w.titulo,
       coalesce(w.inicio, r.registrado_en),
       trim(concat_ws(' ', r.nombre, r.apellidos)),
       w.plantilla_constancia
  from legado.registros_webinar r
  join legado.webinars w on w.marca = r.marca and w.wp_id = r.webinar_wp_id
 where r.tiene_constancia_hoy;

-- Todas las tablas con RLS y sin políticas: solo service_role (que salta RLS) puede leer.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'legado' loop
    execute format('alter table legado.%I enable row level security', t.tablename);
    execute format('revoke all on legado.%I from public, anon, authenticated', t.tablename);
    execute format('grant all on legado.%I to service_role', t.tablename);
  end loop;
end $$;
revoke all on legado.constancias_unificadas from public, anon, authenticated;
grant select on legado.constancias_unificadas to service_role;

-- Funciones para el inicio de sesión con contraseña de WordPress (las llama el servidor con service_role).
-- Cambio (ADR-008, 02/12/2026): viven en el esquema legado, no en public, para no exponerlas en el esquema público.
create or replace function legado.legado_hashes_por_email(p_email text)
returns table (marca text, wp_id bigint, formato text, hash text, cuenta_id uuid)
language sql
security definer
set search_path = ''
as $$
  select p.marca, p.wp_id, p.formato, p.hash, u.cuenta_id
    from legado.password_legado p
    join legado.usuarios u on u.marca = p.marca and u.wp_id = p.wp_id
   where lower(p.email) = lower(trim(p_email))
     and p.migrado_en is null;
$$;

create or replace function legado.legado_marcar_migrado(p_marca text, p_wp_id bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update legado.password_legado set migrado_en = now()
   where marca = p_marca and wp_id = p_wp_id and migrado_en is null;
$$;

revoke all on function legado.legado_hashes_por_email(text) from public, anon, authenticated;
revoke all on function legado.legado_marcar_migrado(text, bigint) from public, anon, authenticated;
grant execute on function legado.legado_hashes_por_email(text) to service_role;
grant execute on function legado.legado_marcar_migrado(text, bigint) to service_role;

-- Agregado (ADR-008, plan de migración 1.3): relación entre los cursos de WordPress y los slugs de la plataforma.
-- Se llena a mano: 22 cursos en WordPress (14 publicados).
create table if not exists legado.mapa_cursos (
  marca       text   not null references public.marcas (id),
  curso_wp_id bigint not null,
  slug        text   not null, -- slug de public.cursos (fase 2) / apps/api/src/data/real/cursos.json
  primary key (marca, curso_wp_id)
);
alter table legado.mapa_cursos enable row level security;
revoke all on legado.mapa_cursos from public, anon, authenticated;
grant all on legado.mapa_cursos to service_role;
