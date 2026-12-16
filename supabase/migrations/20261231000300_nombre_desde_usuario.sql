-- Nombre de los perfiles migrados sin nombre ni apellidos (16/12/2026).
--
-- En WordPress 2,775 de 11,053 cuentas reales nunca llenaron nombre ni apellidos. De ellas, 1,205 se registraron con su
-- nombre como usuario de acceso ("Luis Fernando Vega Castillo"), y ese texto es el nombre a mostrar. Ajusta la decisión
-- del 07/12/2026 (20261207000000): el nombre sigue siendo nombre + apellidos y, solo si los dos están vacíos, se toma el
-- nombre a mostrar cuando parece un nombre: tiene espacio y no trae @, dígitos ni guion bajo. Un usuario como
-- "vetspharma2020" o un correo no se usan: esas cuentas capturan su nombre en Mi perfil.
-- Si viene todo en minúsculas o todo en mayúsculas se pasa a mayúscula inicial; si no, se respeta como lo escribió.
--
--   1. legado.nombre_legado: la regla, en un solo lugar.
--   2. legado.alta_perfil la usa (misma firma que en 20261216000000; solo cambia de dónde sale el nombre).
--   3. Llenado de los perfiles que ya existen sin nombre. Nunca pisa un nombre, ni toca cuentas anonimizadas. Idempotente.

-- 1. Regla del nombre ---------------------------------------------------------------------------------------------------
create or replace function legado.nombre_legado(p_nombre text, p_apellidos text, p_nombre_a_mostrar text)
returns text
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    nullif(btrim(regexp_replace(concat_ws(' ', p_nombre, p_apellidos), '\s+', ' ', 'g')), ''),
    (select case when m = lower(m) or m = upper(m) then initcap(m) else m end
       from (select btrim(regexp_replace(coalesce(p_nombre_a_mostrar, ''), '\s+', ' ', 'g')) as m) x
      where m ~ ' ' and m !~ '[@0-9_]' and char_length(m) <= 120)
  )
$$;
revoke all on function legado.nombre_legado(text, text, text) from public, anon, authenticated, kiron_api;
grant execute on function legado.nombre_legado(text, text, text) to service_role;

-- 2. Alta de perfil con la regla nueva ----------------------------------------------------------------------------------
create or replace function legado.alta_perfil(
  p_marca text,
  p_wp_id bigint,
  p_nivel text default 'sin_dato',
  p_ocupacion_original text default null,
  p_cedula text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cuenta uuid;
  v_nombre text;
  v_ocupacion text;
  v_cedula text;
  v_insertado boolean;
begin
  if p_nivel is null or p_nivel not in ('medico_veterinario', 'estudiante', 'otro', 'sin_dato') then
    raise exception 'nivel inválido';
  end if;
  if exists (select 1 from legado.anonimizaciones a where a.marca = p_marca and a.wp_id = p_wp_id) then
    return 'anonimizado';
  end if;

  select u.cuenta_id, legado.nombre_legado(u.nombre, u.apellidos, u.nombre_a_mostrar)
    into v_cuenta, v_nombre
    from legado.usuarios u
   where u.marca = p_marca and u.wp_id = p_wp_id;
  if not found then
    return 'sin_usuario';
  end if;
  if v_cuenta is null then
    return 'sin_cuenta';
  end if;
  v_ocupacion := nullif(btrim(regexp_replace(coalesce(p_ocupacion_original, ''), '\s+', ' ', 'g')), '');
  v_cedula := regexp_replace(coalesce(p_cedula, ''), '[\s.-]', '', 'g');
  if v_cedula !~ '^[0-9]{1,8}$' then
    v_cedula := null;
  end if;

  insert into public.perfiles as p (cuenta_id, marca, nombre, nivel, ocupacion_original, cedula, perfil_completo)
  values (v_cuenta, p_marca, v_nombre, p_nivel, v_ocupacion, v_cedula, false)
  on conflict (cuenta_id, marca) do update
     set nombre             = coalesce(p.nombre, excluded.nombre),
         nivel              = case when p.nivel = 'sin_dato' then excluded.nivel else p.nivel end,
         ocupacion_original = coalesce(p.ocupacion_original, excluded.ocupacion_original),
         cedula             = coalesce(p.cedula, excluded.cedula)
   where not p.perfil_completo
     and ((p.nombre is null and excluded.nombre is not null)
       or (p.nivel = 'sin_dato' and excluded.nivel <> 'sin_dato')
       or (p.ocupacion_original is null and excluded.ocupacion_original is not null)
       or (p.cedula is null and excluded.cedula is not null))
  returning (xmax = 0) into v_insertado;

  if v_insertado is null then
    return 'sin_cambios';
  end if;
  return case when v_insertado then 'creado' else 'actualizado' end;
end;
$$;
revoke all on function legado.alta_perfil(text, bigint, text, text, text) from public, anon, authenticated, kiron_api;
grant execute on function legado.alta_perfil(text, bigint, text, text, text) to service_role;

-- 3. Perfiles que ya existen sin nombre ---------------------------------------------------------------------------------
update public.perfiles p
   set nombre = n.nombre
  from (select u.cuenta_id, u.marca, legado.nombre_legado(u.nombre, u.apellidos, u.nombre_a_mostrar) as nombre
          from legado.usuarios u
         where u.cuenta_id is not null
           and not exists (select 1 from legado.anonimizaciones a where a.marca = u.marca and a.wp_id = u.wp_id)) n
 where p.cuenta_id = n.cuenta_id
   and p.marca = n.marca
   and p.nombre is null
   and n.nombre is not null;
