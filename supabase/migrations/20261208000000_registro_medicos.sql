-- Registro de médicos nuevos desde la plataforma (POST /api/auth/registro y /api/auth/confirmar).
--   1. public.perfiles.privacidad_aceptada_en: cuándo aceptó la persona el aviso de privacidad al registrarse (LFPDPPP).
--      Nulo en las cuentas migradas de WordPress y en las que da de alta el equipo.
--   2. public.registrar_perfil: alta del perfil de una cuenta nueva. kiron_api no tiene INSERT sobre perfiles (no debe
--      poder elegir el rol); esta función siempre crea rol mvz y nunca toca un perfil existente (on conflict do nothing).
--      perfil_completo = tiene nombre y un nivel distinto de sin_dato (misma regla que PATCH /api/me/perfil).
--      Devuelve true si creó el perfil.

-- 1. Consentimiento ------------------------------------------------------------------------------------------------
alter table public.perfiles add column if not exists privacidad_aceptada_en timestamptz;

-- 2. Alta del perfil -----------------------------------------------------------------------------------------------
create or replace function public.registrar_perfil(
  p_cuenta uuid,
  p_marca text,
  p_nombre text,
  p_cedula text,
  p_nivel text,
  p_privacidad_aceptada boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nombre text := nullif(btrim(regexp_replace(coalesce(p_nombre, ''), '\s+', ' ', 'g')), '');
  v_nivel text := coalesce(p_nivel, 'sin_dato');
  v_creado boolean;
begin
  if v_nivel not in ('medico_veterinario', 'estudiante', 'otro', 'sin_dato') then
    raise exception 'nivel inválido';
  end if;
  insert into public.perfiles (cuenta_id, marca, nombre, cedula, nivel, perfil_completo, rol, privacidad_aceptada_en)
  values (
    p_cuenta, p_marca, v_nombre, p_cedula, v_nivel,
    v_nombre is not null and v_nivel <> 'sin_dato',
    'mvz',
    case when p_privacidad_aceptada then now() end
  )
  on conflict (cuenta_id, marca) do nothing
  returning true into v_creado;
  return coalesce(v_creado, false);
end;
$$;
revoke all on function public.registrar_perfil(uuid, text, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.registrar_perfil(uuid, text, text, text, text, boolean) to service_role, kiron_api;
