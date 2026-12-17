-- Alta de usuarios desde el administrador (17/12/2026).
--
-- public.admin_alta_usuario crea el perfil (rol mvz) de la cuenta de Supabase Auth con ese correo en la marca. La API crea la
-- cuenta con la contraseña que asigna el administrador (POST /api/admin/usuarios, detrás de requireSession("admin")).
-- Nunca cambia un perfil que ya existe. Devuelve creado | ya_existe | sin_cuenta.
-- Recibe el correo porque kiron_api no lee auth.users. privacidad_aceptada_en queda en null: la persona no lo aceptó aquí.
create or replace function public.admin_alta_usuario(p_marca text, p_correo text, p_nombre text, p_cedula text, p_siglas text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre text := nullif(btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g')), '');
  v_siglas text := nullif(btrim(regexp_replace(coalesce(p_siglas, ''), '\s+', ' ', 'g')), '');
  v_cuenta uuid;
begin
  if v_nombre is null then
    raise exception 'nombre requerido';
  end if;
  select id into v_cuenta from auth.users where lower(email) = lower(btrim(coalesce(p_correo, ''))) limit 1;
  if v_cuenta is null then
    return 'sin_cuenta';
  end if;
  insert into public.perfiles (cuenta_id, marca, nombre, cedula, siglas, perfil_completo, rol)
  values (v_cuenta, p_marca, v_nombre, p_cedula, v_siglas, true, 'mvz')
  on conflict (cuenta_id, marca) do nothing;
  return case when found then 'creado' else 'ya_existe' end;
end;
$$;
revoke all on function public.admin_alta_usuario(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_alta_usuario(text, text, text, text, text) to service_role, kiron_api;
