-- Deja el proyecto de Supabase listo para cargar los usuarios reales de WordPress (decisión del 10/12/2026).
-- Borra todo lo ficticio y conserva solo las dos cuentas de prueba que usa el equipo:
--   admin.prueba@kiron.test y medico.prueba@kiron.test (con su perfil, sus registros a webinars y sus certificados).
-- Borra: el esquema legado completo (muestras ficticias), los intentos de login, las demás cuentas .test con sus
-- perfiles, y los registros a webinars y certificados de esas cuentas o sin cuenta.
-- Conserva: marcas, catálogo y webinars (datos públicos reales).
--
-- Candado: si existe CUALQUIER cuenta con un correo que no termine en .test, no borra nada y termina con error.
-- Es decir, solo corre ANTES de la carga real; después de cargar usuarios reales ya no puede correr.
-- Uso: pegar en el SQL Editor del proyecto, o psql "$DATABASE_URL" -f supabase/pruebas/preparar-migracion-real.sql

begin;

do $$
declare reales integer;
begin
  select count(*) into reales from auth.users where email is null or lower(email) not like '%@%.test';
  if reales > 0 then
    raise exception 'Hay % cuenta(s) que no son ficticias (correo .test). No se borró nada.', reales;
  end if;
end $$;

create temporary table cuentas_que_se_quedan on commit drop as
  select id from auth.users where lower(email) in ('admin.prueba@kiron.test', 'medico.prueba@kiron.test');

do $$
declare n integer;
begin
  select count(*) into n from cuentas_que_se_quedan;
  raise notice 'Cuentas de prueba que se conservan: % de 2.', n;
end $$;

-- Esquema legado completo (muestras de generar-muestra-ficticia.mjs).
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'legado' loop
    execute format('truncate table legado.%I cascade', t.tablename);
  end loop;
end $$;

truncate table public.intentos_login restart identity;

-- Registros y certificados de las cuentas que se borran (al borrar la cuenta quedarían huérfanos con cuenta_id nulo).
delete from public.webinar_registros where cuenta_id is null or cuenta_id not in (select id from cuentas_que_se_quedan);
delete from public.constancias where cuenta_id is null or cuenta_id not in (select id from cuentas_que_se_quedan);

-- Cuentas ficticias. Sus perfiles se borran en cascada.
delete from auth.users where id not in (select id from cuentas_que_se_quedan);

commit;
