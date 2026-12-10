-- Revierte la migración de usuarios de WordPress en el proyecto de PRUEBAS (10/12/2026).
--
-- Para repetir la migración desde cero con una exportación nueva. Borra solo lo que trajo la migración:
--   - las cuentas de Supabase Auth creadas por crear-cuentas.mjs (app_metadata.origen = 'wordpress') con sus perfiles
--     (cascada), y sus registros a webinars y constancias de la plataforma nueva, si los hubiera;
--   - todo el esquema legado (usuarios, contraseñas, cursos, inscripciones, constancias, webinars de WordPress...);
--   - los intentos de inicio de sesión.
-- Conserva las cuentas que no vienen de WordPress (las de prueba y las que se dieron de alta en la plataforma), marcas,
-- catálogo, representantes y webinars. Corre en una transacción: si algo falla, no se borra nada.
-- Después: npm run migracion:importar y npm run migracion:cuentas (docs/migracion-usuarios.md).

begin;

create temporary table cuentas_migradas on commit drop as
  select id from auth.users where raw_app_meta_data->>'origen' = 'wordpress';

do $$
declare n integer;
begin
  select count(*) into n from cuentas_migradas;
  raise notice 'Cuentas migradas que se borran: %.', n;
end $$;

-- Primero el legado: así la anonimización de H-024 (trigger al borrar la cuenta) no tiene nada que recorrer.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'legado' loop
    execute format('truncate table legado.%I cascade', t.tablename);
  end loop;
end $$;

delete from public.webinar_registros where cuenta_id in (select id from cuentas_migradas);
delete from public.constancias where cuenta_id in (select id from cuentas_migradas);
delete from auth.users where id in (select id from cuentas_migradas);

-- Lo que el trigger de H-024 haya registrado al borrar las cuentas.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'legado' loop
    execute format('truncate table legado.%I cascade', t.tablename);
  end loop;
end $$;

truncate table public.intentos_login restart identity;

commit;
