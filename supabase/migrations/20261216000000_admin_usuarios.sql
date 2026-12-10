-- Panel de usuarios del administrador y cédula en el alta de perfiles migrados (10/12/2026).
--
--   1. legado.alta_perfil recibe también la cédula capturada en WordPress (campos_registro "Cédula Profesional").
--      Se guarda solo si, sin espacios ni guiones, son de 1 a 8 dígitos (la regla de public.perfiles); si no, se omite.
--      Reemplaza la versión de 4 parámetros (una sobrecarga con valores por defecto haría ambiguas las llamadas).
--   2. Lectura de usuarios para /api/admin/usuarios. kiron_api no puede leer auth.users (correo, alta, último acceso),
--      así que lo hace por funciones security definer que devuelven solo lo que el panel muestra. Nunca devuelven
--      hashes ni datos de contacto (teléfono, WhatsApp). Solo kiron_api y service_role pueden ejecutarlas, y la API
--      solo las llama detrás de requireSession("admin").

-- 1. Alta de perfil con cédula ----------------------------------------------------------------------------------------
drop function if exists legado.alta_perfil(text, bigint, text, text);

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

  select u.cuenta_id, nullif(btrim(regexp_replace(concat_ws(' ', u.nombre, u.apellidos), '\s+', ' ', 'g')), '')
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

-- 2. Lectura para el panel de usuarios ----------------------------------------------------------------------------------
-- Una fila por perfil de la marca. origen: wordpress (vino en la exportación) o plataforma (se registró aquí o lo dio de
-- alta el equipo). wp_pendiente: trae contraseña de WordPress que todavía no se ha usado para entrar.
create or replace view legado.v_admin_usuarios
with (security_barrier = true)
as
select p.marca,
       p.cuenta_id,
       a.email::text                                         as correo,
       p.nombre,
       p.cedula,
       p.nivel,
       p.rol,
       p.perfil_completo,
       case when u.wp_id is null then 'plataforma' else 'wordpress' end as origen,
       coalesce(u.registrado_en, a.created_at)               as registrado_en,
       a.last_sign_in_at                                     as ultimo_acceso,
       coalesce(pl.migrado_en is null and pl.hash is not null, false) as wp_pendiente
  from public.perfiles p
  join auth.users a on a.id = p.cuenta_id
  left join legado.usuarios u on u.cuenta_id = p.cuenta_id and u.marca = p.marca
  left join legado.password_legado pl on pl.marca = u.marca and pl.wp_id = u.wp_id;
revoke all on legado.v_admin_usuarios from public, anon, authenticated, kiron_api;

-- Lista paginada. p_estado: todos | activos (ya entraron) | sin_acceso | wp_pendiente | perfil_incompleto | admin.
-- p_buscar: parte del correo o del nombre, o la cédula exacta. total = filas que cumplen el filtro (para paginar).
create or replace function public.admin_usuarios(
  p_marca text,
  p_buscar text default null,
  p_nivel text default null,
  p_estado text default 'todos',
  p_limite integer default 50,
  p_desde integer default 0
)
returns table (
  cuenta_id uuid,
  correo text,
  nombre text,
  cedula text,
  nivel text,
  rol text,
  perfil_completo boolean,
  origen text,
  registrado_en timestamptz,
  ultimo_acceso timestamptz,
  wp_pendiente boolean,
  total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with b as (select nullif(lower(btrim(coalesce(p_buscar, ''))), '') as q)
  select v.cuenta_id, v.correo, v.nombre, v.cedula, v.nivel, v.rol, v.perfil_completo, v.origen,
         v.registrado_en, v.ultimo_acceso, v.wp_pendiente, count(*) over () as total
    from legado.v_admin_usuarios v, b
   where v.marca = p_marca
     and (b.q is null
          or lower(v.correo) like '%' || b.q || '%'
          or lower(coalesce(v.nombre, '')) like '%' || b.q || '%'
          or v.cedula = b.q)
     and (p_nivel is null or v.nivel = p_nivel)
     and case coalesce(p_estado, 'todos')
           when 'activos' then v.ultimo_acceso is not null
           when 'sin_acceso' then v.ultimo_acceso is null
           when 'wp_pendiente' then v.wp_pendiente
           when 'perfil_incompleto' then not v.perfil_completo
           when 'admin' then v.rol = 'admin'
           else true
         end
   order by v.registrado_en desc nulls last, v.cuenta_id
   limit least(greatest(coalesce(p_limite, 50), 1), 200)
  offset greatest(coalesce(p_desde, 0), 0);
$$;

-- Totales para los indicadores del panel.
create or replace function public.admin_resumen_usuarios(p_marca text)
returns table (total bigint, activos bigint, wp_pendiente bigint, perfil_incompleto bigint, admins bigint, wordpress bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*),
         count(*) filter (where ultimo_acceso is not null),
         count(*) filter (where wp_pendiente),
         count(*) filter (where not perfil_completo),
         count(*) filter (where rol = 'admin'),
         count(*) filter (where origen = 'wordpress')
    from legado.v_admin_usuarios
   where marca = p_marca;
$$;

-- Detalle de una cuenta: lo de la lista más ocupación original y ubicación de WordPress, y sus certificados.
create or replace function public.admin_usuario(p_marca text, p_cuenta uuid)
returns table (
  cuenta_id uuid,
  correo text,
  nombre text,
  cedula text,
  nivel text,
  rol text,
  perfil_completo boolean,
  origen text,
  registrado_en timestamptz,
  ultimo_acceso timestamptz,
  wp_pendiente boolean,
  ocupacion_original text,
  ciudad text,
  estado text,
  pais text,
  certificados bigint,
  webinars bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select v.cuenta_id, v.correo, v.nombre, v.cedula, v.nivel, v.rol, v.perfil_completo, v.origen,
         v.registrado_en, v.ultimo_acceso, v.wp_pendiente,
         p.ocupacion_original, u.ciudad, u.estado, u.pais,
         (select count(*) from public.constancias c where c.cuenta_id = v.cuenta_id),
         (select count(*) from public.webinar_registros r where r.cuenta_id = v.cuenta_id)
    from legado.v_admin_usuarios v
    join public.perfiles p on p.cuenta_id = v.cuenta_id and p.marca = v.marca
    left join legado.usuarios u on u.cuenta_id = v.cuenta_id and u.marca = v.marca
   where v.marca = p_marca and v.cuenta_id = p_cuenta;
$$;

revoke all on function public.admin_usuarios(text, text, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.admin_resumen_usuarios(text) from public, anon, authenticated;
revoke all on function public.admin_usuario(text, uuid) from public, anon, authenticated;
grant execute on function public.admin_usuarios(text, text, text, text, integer, integer) to service_role, kiron_api;
grant execute on function public.admin_resumen_usuarios(text) to service_role, kiron_api;
grant execute on function public.admin_usuario(text, uuid) to service_role, kiron_api;
