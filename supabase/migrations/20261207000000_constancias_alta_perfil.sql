-- Base de la migración de WordPress (plan de migración, pasos 1 y 2; ADR-007 fase 3 y ADR-008). Solo esquema, sin datos.
--   1. public.constancias: constancia como registro propio de la plataforma (folio, curso o webinar, fecha, origen).
--      cuenta_id con ON DELETE SET NULL, nunca CASCADE (H-024): borrar una cuenta no borra sus constancias.
--      Sin columna de nombre: el nombre del titular sale del perfil (o de legado) al mostrarla; así no hay nada que
--      anonimizar aquí. Todavía nadie la escribe: la transformación legado -> public y la API llegan después.
--   2. kiron_api lee lo necesario para verificar folios de Tutor desde legado: constancias_cursos, unas columnas de
--      legado.cursos (nunca contenido, que trae preguntas y respuestas de examen) y la vista constancias_unificadas.
--      Ninguna tabla con contraseñas, correos o datos de contacto.
--   3. legado.alta_perfil: da de alta public.perfiles desde legado.usuarios para crear-cuentas.mjs. Solo service_role.
--      Nombre = nombre + apellidos (decisión del 07/12/2026; nombre_a_mostrar no se usa porque suele ser el usuario de
--      acceso). El nivel llega ya normalizado como parámetro (normalizarNivel de @kiron/shared, una sola regla para API
--      y scripts); la columna de ocupación de la exportación sigue sin confirmar ([FALTA DATO], ADR-008).
--      Nunca toca el rol ni un perfil completo. Idempotente.

-- 1. Constancias -----------------------------------------------------------------------------------------------------
create table if not exists public.constancias (
  -- KI-AAAA-NNNNNN (plataforma) o cert_hash de Tutor (hex en minúsculas; se conserva al migrar).
  folio           text        primary key check (folio ~ '^KI-[0-9]{4}-[0-9]{6}$' or folio ~ '^[a-f0-9]{8,64}$'),
  cuenta_id       uuid        references auth.users (id) on delete set null,
  tipo            text        not null check (tipo in ('curso', 'diplomado', 'webinar')),
  -- Slug del curso o del webinar en la plataforma.
  ref             text        not null,
  titulo          text        not null,
  fecha           date        not null,
  origen          text        not null check (origen in ('migrada', 'academia', 'webinar')),
  -- Plantilla de constancia (id de la plataforma o clave de Tutor). Null = diseño por defecto.
  plantilla       text,
  -- Folio con el que se emitió en WordPress, si cambió al migrar (webinars: Tutor no les daba folio).
  folio_original  text,
  creada_en       timestamptz not null default now()
);
create index if not exists constancias_cuenta_idx on public.constancias (cuenta_id);
create unique index if not exists constancias_folio_original_idx on public.constancias (folio_original) where folio_original is not null;

alter table public.constancias enable row level security;
revoke all on public.constancias from public, anon, authenticated;
grant all on public.constancias to service_role;

-- 2. Lectura de legado para verificar folios ------------------------------------------------------------------------
grant select on legado.constancias_cursos to kiron_api;
grant select (marca, wp_id, slug, titulo, estado) on legado.cursos to kiron_api;
grant select on legado.constancias_unificadas to kiron_api;

-- Las tablas de legado tienen RLS activo y kiron_api no lo salta: necesita política explícita de solo lectura.
drop policy if exists kiron_api_lectura on legado.constancias_cursos;
create policy kiron_api_lectura on legado.constancias_cursos for select to kiron_api using (true);
drop policy if exists kiron_api_lectura on legado.cursos;
create policy kiron_api_lectura on legado.cursos for select to kiron_api using (true);

-- 3. Alta de perfiles desde legado ----------------------------------------------------------------------------------
-- Devuelve: creado | actualizado | sin_cambios (perfil completo o sin datos nuevos) | sin_cuenta | sin_usuario | anonimizado.
-- Con un perfil ya existente e incompleto solo llena lo que falta (nombre vacío, nivel sin_dato, ocupación vacía).
create or replace function legado.alta_perfil(p_marca text, p_wp_id bigint, p_nivel text default 'sin_dato', p_ocupacion_original text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cuenta uuid;
  v_nombre text;
  v_ocupacion text;
  v_insertado boolean;
begin
  if p_nivel is null or p_nivel not in ('medico_veterinario', 'estudiante', 'otro', 'sin_dato') then
    raise exception 'nivel inválido';
  end if;
  if exists (select 1 from legado.anonimizaciones a where a.marca = p_marca and a.wp_id = p_wp_id) then
    return 'anonimizado';
  end if;

  select u.cuenta_id, nullif(btrim(regexp_replace(concat_ws(' ', u.nombre, u.apellidos), '\s+', ' ', 'g')), '')
    into v_cuenta, v_nombre
    from legado.usuarios u
   where u.marca = p_marca and u.wp_id = p_wp_id;
  if not found then
    return 'sin_usuario';
  end if;
  if v_cuenta is null then
    return 'sin_cuenta';
  end if;
  v_ocupacion := nullif(btrim(regexp_replace(coalesce(p_ocupacion_original, ''), '\s+', ' ', 'g')), '');

  insert into public.perfiles as p (cuenta_id, marca, nombre, nivel, ocupacion_original, perfil_completo)
  values (v_cuenta, p_marca, v_nombre, p_nivel, v_ocupacion, false)
  on conflict (cuenta_id, marca) do update
     set nombre             = coalesce(p.nombre, excluded.nombre),
         nivel              = case when p.nivel = 'sin_dato' then excluded.nivel else p.nivel end,
         ocupacion_original = coalesce(p.ocupacion_original, excluded.ocupacion_original)
   where not p.perfil_completo
     and ((p.nombre is null and excluded.nombre is not null)
       or (p.nivel = 'sin_dato' and excluded.nivel <> 'sin_dato')
       or (p.ocupacion_original is null and excluded.ocupacion_original is not null))
  returning (xmax = 0) into v_insertado;

  if v_insertado is null then
    return 'sin_cambios';
  end if;
  return case when v_insertado then 'creado' else 'actualizado' end;
end;
$$;
revoke all on function legado.alta_perfil(text, bigint, text, text) from public, anon, authenticated, kiron_api;
grant execute on function legado.alta_perfil(text, bigint, text, text) to service_role;
