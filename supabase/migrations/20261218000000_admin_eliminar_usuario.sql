-- Eliminar usuarios desde el panel del administrador (10/12/2026).
--
-- public.admin_eliminar_perfil borra el perfil de la cuenta en la marca y responde si le quedan perfiles en otras marcas.
-- La API (DELETE /api/admin/usuarios/:id) borra además la cuenta de Supabase Auth cuando ya no le queda ninguno. Así,
-- eliminar a alguien en Kirón no le quita su cuenta en Pet's Pharma o Vets Pharma.
-- H-024 se cumple solo: el trigger de perfiles anonimiza el legado de esa marca, y al borrar la cuenta el de todas; los
-- certificados se conservan con su folio (cuenta_id queda en null).
-- kiron_api no tiene DELETE sobre perfiles: esta función es la única vía, y la API solo la llama detrás de
-- requireSession("admin"), sin permitir que alguien se elimine a sí mismo ni al último administrador.
-- Devuelve: null si la cuenta no tenía perfil en la marca; si no, cuántos perfiles le quedan en otras marcas.

create or replace function public.admin_eliminar_perfil(p_marca text, p_cuenta uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.perfiles where cuenta_id = p_cuenta and marca = p_marca;
  if not found then
    return null;
  end if;
  return (select count(*)::integer from public.perfiles where cuenta_id = p_cuenta);
end;
$$;
revoke all on function public.admin_eliminar_perfil(text, uuid) from public, anon, authenticated;
grant execute on function public.admin_eliminar_perfil(text, uuid) to service_role, kiron_api;
