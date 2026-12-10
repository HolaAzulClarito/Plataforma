-- Correo y contraseña cambiados por el administrador (10/12/2026).
--
-- En Editar usuario el administrador cambia el correo y pone una contraseña nueva directamente, sin mandar correos. La API
-- actualiza la cuenta en Supabase Auth (service_role) y luego llama a esta función para que el legado de WordPress no se
-- quede atrás:
--   - correo nuevo: legado.usuarios y legado.password_legado pasan al correo nuevo. Si la cuenta seguía con su contraseña de
--     WordPress, puede entrar con ella usando el correo nuevo, y el correo anterior ya no abre nada.
--   - contraseña nueva: la contraseña de WordPress se da por migrada (hash en null). Solo vale la que puso el administrador.
-- Aplica a la cuenta en todas las marcas, como la cuenta de Auth. kiron_api no lee ni escribe el esquema legado: esta
-- función es la única vía, y la API solo la llama desde PATCH /api/admin/usuarios/:id, detrás de requireSession("admin").

create or replace function public.admin_sincronizar_legado(p_cuenta uuid, p_correo text, p_password_nueva boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_correo text := nullif(lower(btrim(coalesce(p_correo, ''))), '');
begin
  if v_correo is not null then
    update legado.usuarios u
       set email = v_correo
     where u.cuenta_id = p_cuenta
       and not exists (select 1 from legado.usuarios o where o.marca = u.marca and lower(o.email) = v_correo and o.wp_id <> u.wp_id);
    update legado.password_legado p
       set email = v_correo
      from legado.usuarios u
     where u.cuenta_id = p_cuenta and u.marca = p.marca and u.wp_id = p.wp_id;
  end if;
  if coalesce(p_password_nueva, false) then
    update legado.password_legado p
       set migrado_en = now(), hash = null
      from legado.usuarios u
     where u.cuenta_id = p_cuenta and u.marca = p.marca and u.wp_id = p.wp_id and p.migrado_en is null;
  end if;
end;
$$;
revoke all on function public.admin_sincronizar_legado(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_sincronizar_legado(uuid, text, boolean) to service_role, kiron_api;
