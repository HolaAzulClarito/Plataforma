-- H-024: al eliminar una cuenta o un perfil se borran los datos personales, pero las constancias emitidas se conservan.
-- La constancia es un registro propio: nunca se borra en cascada. Se desvincula y se anonimiza el titular; el folio,
-- el curso o webinar, la fecha y la verificación del folio quedan íntegros.
--
-- Qué pasa al borrar:
--   Cuenta (auth.users)  -> perfiles: se borran (cascada, ya en 20261202000200).
--                           legado de TODAS las marcas de la cuenta: se anonimiza (trigger antes de borrar).
--                           legado.usuarios.cuenta_id: queda en null (on delete set null, ya en 20261202000100).
--   Perfil (una marca)   -> legado de ESA marca: se anonimiza. La cuenta y los perfiles de otras marcas siguen.
--
-- Anonimizar = vaciar los datos que identifican a la persona y conservar lo demás:
--   legado.usuarios            correo -> marcador sin datos; nombre, teléfono, ubicación, foto y campos libres -> null.
--   legado.password_legado     se borra.
--   legado.constancias_cursos  nombre_titular -> null. Folio, curso y fecha se conservan.
--   legado.registros_webinar   correo, nombre, apellidos, teléfono y campos libres -> null. El registro y su constancia se conservan.
--   legado.calificaciones_curso comentario -> null (texto libre). Las estrellas se conservan.
--   legado.intentos_examen     datos -> solo las claves de calificación (lista blanca, legado.datos_examen_sin_personales).
--   legado.respuestas_examen   Se quitan respuestas escritas (given_answer), attempt_info y cualquier columna no listada.
--                              user_id, puntajes y estado se conservan: sostienen la nota final de la constancia (ADR-006).
-- legado.anonimizaciones guarda solo (marca, wp_id). Unos triggers de carga la consultan en cada insert o update de
-- legado: si el importador (o cualquier otra carga) vuelve a traer a esa persona en el corte final, la contraseña se
-- omite y los demás datos personales entran ya vacíos. Las constancias, inscripciones y calificaciones sí se cargan.
-- Limitación: un registro a webinar sin usuario_wp_id (solo correo) no se puede reconocer, porque el correo ya no se guarda.
--
-- Fase 3 (public.constancias, todavía no existe): misma regla. cuenta_id referencia auth.users con on delete set null,
-- nunca cascade, y el nombre del titular se anonimiza. Ver ADR-008.

create table if not exists legado.anonimizaciones (
  marca           text        not null references public.marcas (id),
  wp_id           bigint      not null,
  anonimizado_en  timestamptz not null default now(),
  primary key (marca, wp_id)
);
alter table legado.anonimizaciones enable row level security;
revoke all on legado.anonimizaciones from public, anon, authenticated;
grant all on legado.anonimizaciones to service_role;

-- p_marca null = todas las marcas de la cuenta. Idempotente.
-- Lista blanca de claves de Tutor LMS que se conservan en intentos y respuestas de examen.
create or replace function legado.datos_examen_sin_personales(p_tipo text, p_datos jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(d.key, d.value), '{}'::jsonb)
    from jsonb_each(p_datos) d
   where d.key = any (case p_tipo
     when 'intento' then array['attempt_id', 'course_id', 'quiz_id', 'user_id', 'total_questions', 'total_answered_questions',
                               'total_marks', 'earned_marks', 'attempt_status', 'attempt_started_at', 'attempt_ended_at',
                               'is_manually_reviewed', 'manually_reviewed_at', 'result']
     when 'respuesta' then array['attempt_answer_id', 'user_id', 'quiz_id', 'question_id', 'quiz_attempt_id', 'question_mark',
                                 'achieved_mark', 'minus_mark', 'is_correct']
     else array[]::text[] end);
$$;

create or replace function legado.anonimizar_cuenta(p_cuenta uuid, p_marca text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Registros a webinars: los ligados al usuario y los hechos con su correo sin cuenta ligada.
  update legado.registros_webinar r
     set email = null, nombre = null, apellidos = null, telefono = null, campos_extra = null
    from legado.usuarios u
   where u.cuenta_id = p_cuenta
     and (p_marca is null or u.marca = p_marca)
     and r.marca = u.marca
     and (r.usuario_wp_id = u.wp_id or lower(r.email) = lower(u.email));

  update legado.constancias_cursos c
     set nombre_titular = null
    from legado.usuarios u
   where u.cuenta_id = p_cuenta
     and (p_marca is null or u.marca = p_marca)
     and c.marca = u.marca and c.usuario_wp_id = u.wp_id;

  update legado.calificaciones_curso k
     set comentario = null
    from legado.usuarios u
   where u.cuenta_id = p_cuenta
     and (p_marca is null or u.marca = p_marca)
     and k.marca = u.marca and k.usuario_wp_id = u.wp_id;

  update legado.intentos_examen e
     set datos = legado.datos_examen_sin_personales('intento', e.datos)
    from legado.usuarios u
   where u.cuenta_id = p_cuenta
     and (p_marca is null or u.marca = p_marca)
     and e.marca = u.marca and e.user_id = u.wp_id;

  update legado.respuestas_examen e
     set datos = legado.datos_examen_sin_personales('respuesta', e.datos)
    from legado.usuarios u
   where u.cuenta_id = p_cuenta
     and (p_marca is null or u.marca = p_marca)
     and e.marca = u.marca and e.user_id = u.wp_id;

  delete from legado.password_legado p
   using legado.usuarios u
   where u.cuenta_id = p_cuenta
     and (p_marca is null or u.marca = p_marca)
     and p.marca = u.marca and p.wp_id = u.wp_id;

  insert into legado.anonimizaciones (marca, wp_id)
  select u.marca, u.wp_id
    from legado.usuarios u
   where u.cuenta_id = p_cuenta
     and (p_marca is null or u.marca = p_marca)
  on conflict (marca, wp_id) do nothing;

  -- Al final: las consultas anteriores usan el correo original. El marcador es único por marca y no es un correo real.
  update legado.usuarios u
     set email = 'anonimizado-' || u.marca || '-' || u.wp_id || '@anonimo.invalid',
         user_login = null, nombre_a_mostrar = null, nombre = null, apellidos = null,
         telefono = null, whatsapp = null, ciudad = null, estado = null, pais = null,
         como_nos_conocio = null, foto_url = null, instructor_cargo = null, instructor_bio = null,
         campos_registro = null
   where u.cuenta_id = p_cuenta
     and (p_marca is null or u.marca = p_marca);
end;
$$;

create or replace function legado.tr_anonimizar_cuenta_borrada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform legado.anonimizar_cuenta(old.id, null);
  return old;
end;
$$;

create or replace function legado.tr_anonimizar_perfil_borrado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform legado.anonimizar_cuenta(old.cuenta_id, old.marca);
  return old;
end;
$$;

-- BEFORE: tiene que correr mientras legado.usuarios.cuenta_id todavía apunta a la cuenta (después queda en null).
drop trigger if exists h024_anonimizar_legado on auth.users;
create trigger h024_anonimizar_legado
  before delete on auth.users
  for each row execute function legado.tr_anonimizar_cuenta_borrada();

drop trigger if exists h024_anonimizar_legado on public.perfiles;
create trigger h024_anonimizar_legado
  after delete on public.perfiles
  for each row execute function legado.tr_anonimizar_perfil_borrado();

-- Guardas de carga: una persona en legado.anonimizaciones no vuelve a entrar con datos personales.
create or replace function legado.tr_h024_carga()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wp_id bigint;
begin
  -- Ramas separadas: cada tabla nombra distinto la columna del usuario de WordPress.
  if tg_table_name in ('usuarios', 'password_legado') then
    v_wp_id := new.wp_id;
  elsif tg_table_name in ('intentos_examen', 'respuestas_examen') then
    v_wp_id := new.user_id;
  else
    v_wp_id := new.usuario_wp_id;
  end if;
  if v_wp_id is null
     or not exists (select 1 from legado.anonimizaciones a where a.marca = new.marca and a.wp_id = v_wp_id) then
    return new;
  end if;

  if tg_table_name = 'password_legado' then
    return null; -- se omite
  elsif tg_table_name = 'usuarios' then
    new.email := 'anonimizado-' || new.marca || '-' || new.wp_id || '@anonimo.invalid';
    new.user_login := null; new.nombre_a_mostrar := null; new.nombre := null; new.apellidos := null;
    new.telefono := null; new.whatsapp := null; new.ciudad := null; new.estado := null; new.pais := null;
    new.como_nos_conocio := null; new.foto_url := null; new.instructor_cargo := null; new.instructor_bio := null;
    new.campos_registro := null;
  elsif tg_table_name = 'constancias_cursos' then
    new.nombre_titular := null;
  elsif tg_table_name = 'registros_webinar' then
    new.email := null; new.nombre := null; new.apellidos := null; new.telefono := null; new.campos_extra := null;
  elsif tg_table_name = 'calificaciones_curso' then
    new.comentario := null;
  elsif tg_table_name = 'intentos_examen' then
    new.datos := legado.datos_examen_sin_personales('intento', new.datos);
  elsif tg_table_name = 'respuestas_examen' then
    new.datos := legado.datos_examen_sin_personales('respuesta', new.datos);
  end if;
  return new;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['usuarios', 'password_legado', 'constancias_cursos', 'registros_webinar', 'calificaciones_curso',
                           'intentos_examen', 'respuestas_examen'] loop
    execute format('drop trigger if exists h024_carga on legado.%I', t);
    execute format('create trigger h024_carga before insert or update on legado.%I for each row execute function legado.tr_h024_carga()', t);
  end loop;
end $$;

revoke all on function legado.anonimizar_cuenta(uuid, text) from public, anon, authenticated;
revoke all on function legado.tr_h024_carga() from public, anon, authenticated;
revoke all on function legado.datos_examen_sin_personales(text, jsonb) from public, anon, authenticated;
revoke all on function legado.tr_anonimizar_cuenta_borrada() from public, anon, authenticated;
revoke all on function legado.tr_anonimizar_perfil_borrado() from public, anon, authenticated;
grant execute on function legado.anonimizar_cuenta(uuid, text) to service_role;

-- Constancias de webinar con titular anonimizado: nombre_titular null en lugar de cadena vacía.
-- Mismas columnas y tipos que en 20261202000100; solo cambia esa expresión.
create or replace view legado.constancias_unificadas as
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
       nullif(trim(concat_ws(' ', r.nombre, r.apellidos)), ''),
       w.plantilla_constancia
  from legado.registros_webinar r
  join legado.webinars w on w.marca = r.marca and w.wp_id = r.webinar_wp_id
 where r.tiene_constancia_hoy;
