-- Limpieza de datos FICTICIOS del proyecto de Supabase de PRUEBAS. Nunca se corre en producción.
-- Borra: todo el esquema legado (muestra ficticia), perfiles, intentos de login y las cuentas de auth.users
-- con correo del dominio reservado .test (p. ej. @ejemplo.test, @ficticio.test). Conserva: marcas y catálogo (datos públicos reales del seed).
--
-- Candado: si existe CUALQUIER cuenta con un correo que no termine en .test, no borra nada y termina con error.
-- Así no puede vaciar un proyecto que ya tenga cuentas reales.
-- Uso: pegar en el SQL Editor del proyecto de pruebas, o psql "$DATABASE_URL" -f supabase/pruebas/limpiar-datos-ficticios.sql

begin;

do $$
declare reales integer;
begin
  select count(*) into reales from auth.users where email is null or lower(email) not like '%@%.test';
  if reales > 0 then
    raise exception 'Hay % cuenta(s) que no son ficticias (correo .test). No se borró nada.', reales;
  end if;
end $$;

-- Esquema legado completo (muestra de generar-muestra-ficticia.mjs).
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'legado' loop
    execute format('truncate table legado.%I cascade', t.tablename);
  end loop;
end $$;

truncate table public.intentos_login restart identity;
truncate table public.perfiles;
delete from auth.users where lower(email) like '%@%.test';

commit;
