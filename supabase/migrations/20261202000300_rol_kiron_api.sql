-- Rol propio de la API (ADR-007 y ADR-008, aprobados el 02/12/2026): la API en Render NO se conecta como postgres.
-- Menor privilegio: solo lo que la API usa hoy. Cada etapa agrega sus permisos en su propia migración.
--
-- Etapa 1 (esta migración): lectura del catálogo y de las marcas.
-- Etapa 2 (pendiente): perfiles, intentos_login, lectura de constancias en legado y ejecución de
--   legado.legado_hashes_por_email / legado.legado_marcar_migrado.
--
-- El rol se crea SIN contraseña ni login. La contraseña nunca va al repositorio: se asigna a mano en el SQL Editor
-- (ver supabase/README.md, "Rol de la API").

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'kiron_api') then
    create role kiron_api nologin noinherit nocreatedb nocreaterole nobypassrls;
  end if;
end $$;

grant usage on schema public to kiron_api;

grant select on
  public.marcas,
  public.categorias,
  public.productos,
  public.paises,
  public.zonas_representacion,
  public.representantes,
  public.videos
to kiron_api;

-- Las tablas tienen RLS activo. kiron_api no salta RLS: necesita una política de lectura explícita por tabla.
-- Solo para kiron_api y solo select; anon y authenticated siguen sin ninguna política.
do $$
declare t text;
begin
  foreach t in array array['marcas', 'categorias', 'productos', 'paises', 'zonas_representacion', 'representantes', 'videos'] loop
    execute format('drop policy if exists kiron_api_lectura on public.%I', t);
    execute format('create policy kiron_api_lectura on public.%I for select to kiron_api using (true)', t);
  end loop;
end $$;
