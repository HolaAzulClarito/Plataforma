-- Panel de usuarios con dos vistas, Usuarios y Administradores, y alta de administradores (10/12/2026).
--
--   1. public.admin_usuarios acepta p_estado = 'medicos' (solo rol mvz) para la vista Usuarios. Misma firma.
--   2. public.admin_alta_administrador: da rol admin a la cuenta de Supabase Auth de ese correo en la marca. kiron_api no puede
--      escribir el rol en public.perfiles (20261204000200_auth_kiron_api.sql); esta función es la única vía, y la API
--      solo la llama desde POST /api/admin/usuarios/administradores, detrás de requireSession("admin").
--      Sin perfil: lo crea completo (nombre, nivel otro). Con perfil de médico: lo promueve y conserva sus datos.
--      Devuelve creado | promovido | ya_era_admin | sin_cuenta (la API crea la cuenta en Auth y vuelve a llamar).
--      Recibe el correo porque kiron_api no lee auth.users.

-- 1. Lista con la vista de médicos ---------------------------------------------------------------------------------------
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
           when 'medicos' then v.rol = 'mvz'
           else true
         end
   order by v.registrado_en desc nulls last, v.cuenta_id
   limit least(greatest(coalesce(p_limite, 50), 1), 200)
  offset greatest(coalesce(p_desde, 0), 0);
$$;

-- 2. Alta de administradores --------------------------------------------------------------------------------------------
create or replace function public.admin_alta_administrador(p_marca text, p_correo text, p_nombre text)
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
  if v_nombre is null then
    raise exception 'nombre requerido';
  end if;
  select id into v_cuenta from auth.users where lower(email) = lower(btrim(coalesce(p_correo, ''))) limit 1;
  if v_cuenta is null then
    return 'sin_cuenta';
  end if;
  select rol into v_rol from public.perfiles where cuenta_id = v_cuenta and marca = p_marca;
  if not found then
    insert into public.perfiles (cuenta_id, marca, nombre, nivel, perfil_completo, rol)
    values (v_cuenta, p_marca, v_nombre, 'otro', true, 'admin');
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
