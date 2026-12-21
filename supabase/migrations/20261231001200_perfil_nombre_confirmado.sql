-- Confirmación de nombre en el primer acceso (K-11, 21/12/2026).
--
-- 1. public.perfiles gana nombre_confirmado (por defecto true, para conservar el bloqueo de K-33 en cuentas ya existentes
--    y en los registros propios desde la plataforma).
-- 2. kiron_api puede actualizar nombre_confirmado (una sola vez, cuando el médico confirma su nombre).
-- 3. public.admin_alta_usuario crea el perfil con nombre_confirmado = false: las cuentas dadas de alta desde el
--    administrador o por inscripción automática Excel/CSV (K-09) confirman o corrigen su nombre en su primer ingreso;
--    después queda bloqueado como en K-33.

alter table public.perfiles
  add column if not exists nombre_confirmado boolean not null default true;

grant update (nombre_confirmado) on public.perfiles to kiron_api;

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
  insert into public.perfiles (cuenta_id, marca, nombre, cedula, siglas, perfil_completo, nombre_confirmado, rol)
  values (v_cuenta, p_marca, v_nombre, p_cedula, v_siglas, true, false, 'mvz')
  on conflict (cuenta_id, marca) do nothing;
  return case when found then 'creado' else 'ya_existe' end;
end;
$$;
revoke all on function public.admin_alta_usuario(text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_alta_usuario(text, text, text, text, text) to service_role, kiron_api;
