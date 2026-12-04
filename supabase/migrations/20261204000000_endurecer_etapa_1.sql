-- Endurecimiento de la Etapa 1 (ADR-007): permisos de anon y authenticated, y actualizado_en automático.
--
-- 1. Supabase da por defecto a anon y authenticated todos los permisos sobre lo que se crea en public. RLS sin
--    políticas bloquea las filas, pero no el permiso (TRUNCATE no pasa por RLS). El frontend nunca habla con Supabase
--    directamente (ADR-007), así que estos roles no necesitan nada en public. perfiles e intentos_login ya los
--    revocaban; aquí se cierra el catálogo, las marcas y las secuencias, y se quitan los permisos por defecto para
--    que las tablas de las fases 2 y 3 nazcan cerradas.
-- 2. productos y perfiles tienen actualizado_en, pero nada la cambiaba al modificar una fila.

revoke all on
  public.marcas,
  public.categorias,
  public.productos,
  public.paises,
  public.zonas_representacion,
  public.representantes,
  public.videos
from public, anon, authenticated;

revoke all on all sequences in schema public from public, anon, authenticated;

alter default privileges in schema public revoke all on tables    from public, anon, authenticated;
alter default privileges in schema public revoke all on sequences from public, anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;

create or replace function public.set_actualizado_en()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;

revoke all on function public.set_actualizado_en() from public, anon, authenticated;

drop trigger if exists productos_actualizado_en on public.productos;
create trigger productos_actualizado_en
  before update on public.productos
  for each row execute function public.set_actualizado_en();

drop trigger if exists perfiles_actualizado_en on public.perfiles;
create trigger perfiles_actualizado_en
  before update on public.perfiles
  for each row execute function public.set_actualizado_en();
