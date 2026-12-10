-- Quitar el rol de administrador y alta sin nombre (10/12/2026).
--
-- 1. public.admin_alta_administrador ya no exige nombre: el formulario pide solo correo y contraseña, como un registro.
--    Si la cuenta no tenía perfil en la marca, se crea sin nombre (perfil incompleto); el nombre se corrige en Editar o lo
--    completa la persona en su perfil. Con perfil de médico conserva sus datos, igual que antes.
-- 2. public.admin_quitar_administrador regresa una cuenta de administrador a médico (rol mvz) en la marca. kiron_api no
--    puede escribir el rol en public.perfiles; esta función es la única vía, y la API solo la llama detrás de
--    requireSession("admin") y sin permitir que alguien se lo quite a sí mismo.
--    Devuelve quitado | no_era_admin | ultimo_admin, o null si la cuenta no tiene perfil en la marca. ultimo_admin protege
--    también contra dos solicitudes simultáneas: la marca nunca se queda sin administradores.

-- 1. Alta sin nombre -----------------------------------------------------------------------------------------------------
create or replace function public.admin_alta_administrador(p_marca text, p_correo text, p_nombre text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre text := nullif(btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g')), '');
  v_rol text;
  v_cuenta uuid;
begin
  select id into v_cuenta from auth.users where lower(email) = lower(btrim(coalesce(p_correo, ''))) limit 1;
  if v_cuenta is null then
    return 'sin_cuenta';
  end if;
  select rol into v_rol from public.perfiles where cuenta_id = v_cuenta and marca = p_marca;
  if not found then
    insert into public.perfiles (cuenta_id, marca, nombre, nivel, perfil_completo, rol)
    values (v_cuenta, p_marca, v_nombre, 'otro', v_nombre is not null, 'admin');
    return 'creado';
  end if;
  if v_rol = 'admin' then
    return 'ya_era_admin';
  end if;
  update public.perfiles
     set rol = 'admin', nombre = coalesce(nombre, v_nombre)
   where cuenta_id = v_cuenta and marca = p_marca;
  return 'promovido';
end;
$$;
revoke all on function public.admin_alta_administrador(text, text, text) from public, anon, authenticated;
grant execute on function public.admin_alta_administrador(text, text, text) to service_role, kiron_api;

-- 2. Quitar el rol de administrador -------------------------------------------------------------------------------------
create or replace function public.admin_quitar_administrador(p_marca text, p_cuenta uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rol text;
begin
  /* Bloquea los perfiles de administrador de la marca para que dos solicitudes no dejen la marca sin ninguno. */
  perform 1 from public.perfiles where marca = p_marca and rol = 'admin' for update;
  select rol into v_rol from public.perfiles where cuenta_id = p_cuenta and marca = p_marca;
  if not found then
    return null;
  end if;
  if v_rol <> 'admin' then
    return 'no_era_admin';
  end if;
  if (select count(*) from public.perfiles where marca = p_marca and rol = 'admin') <= 1 then
    return 'ultimo_admin';
  end if;
  update public.perfiles set rol = 'mvz' where cuenta_id = p_cuenta and marca = p_marca;
  return 'quitado';
end;
$$;
revoke all on function public.admin_quitar_administrador(text, uuid) from public, anon, authenticated;
grant execute on function public.admin_quitar_administrador(text, uuid) to service_role, kiron_api;
