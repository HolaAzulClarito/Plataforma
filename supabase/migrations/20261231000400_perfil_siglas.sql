-- Siglas del nivel académico (17/12/2026). Las escribe la persona en Mi perfil o al registrarse, como texto libre y opcional
-- (MVZ, PMVZ, EMVZ…). Sustituyen en pantalla a la lista médico veterinario / estudiante / otro.
--
-- 1. public.perfiles.siglas, con permiso de edición para kiron_api. La columna nivel se conserva como dato interno.
-- 2. Llenado desde el nivel capturado en WordPress, solo si era MVZ, PMVZ o EMVZ; también al crear o migrar un perfil.
--    Nunca pisa lo que la persona haya capturado.
-- 3. public.registrar_perfil con siglas (firma nueva; la anterior sigue para la API que esté en línea al aplicar esto).
--    El perfil queda completo con el nombre.
-- 4. admin_usuarios y admin_usuario devuelven siglas; la búsqueda también las encuentra.
-- Se aplica ANTES de publicar la API que las usa.

-- 1. Columna -----------------------------------------------------------------------------------------------------------
alter table public.perfiles add column if not exists siglas text
  check (siglas is null or (siglas = btrim(siglas) and char_length(siglas) between 1 and 30));
grant update (siglas) on public.perfiles to kiron_api;

-- 2. Nivel de WordPress ------------------------------------------------------------------------------------------------
create or replace function legado.siglas_legado(p_ocupacion text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when s in ('MVZ', 'PMVZ', 'EMVZ') then s end
    from (select upper(regexp_replace(coalesce(p_ocupacion, ''), '[.\s]', '', 'g')) as s) x
$$;
revoke all on function legado.siglas_legado(text) from public, anon, authenticated, kiron_api;

create or replace function public.tr_perfiles_siglas_legado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.siglas is null and new.ocupacion_original is not null
     and (tg_op = 'INSERT' or new.ocupacion_original is distinct from old.ocupacion_original) then
    new.siglas := legado.siglas_legado(new.ocupacion_original);
  end if;
  return new;
end;
$$;
revoke all on function public.tr_perfiles_siglas_legado() from public, anon, authenticated;
drop trigger if exists perfiles_siglas_legado on public.perfiles;
create trigger perfiles_siglas_legado
  before insert or update of ocupacion_original on public.perfiles
  for each row execute function public.tr_perfiles_siglas_legado();

update public.perfiles
   set siglas = legado.siglas_legado(ocupacion_original)
 where siglas is null and legado.siglas_legado(ocupacion_original) is not null;

-- 3. Registro ----------------------------------------------------------------------------------------------------------
create or replace function public.registrar_perfil(
  p_cuenta uuid,
  p_marca text,
  p_nombre text,
  p_cedula text,
  p_nivel text,
  p_privacidad_aceptada boolean,
  p_siglas text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_creado boolean;
begin
  v_creado := public.registrar_perfil(p_cuenta, p_marca, p_nombre, p_cedula, p_nivel, p_privacidad_aceptada);
  if v_creado then
    update public.perfiles
       set siglas = coalesce(nullif(btrim(regexp_replace(coalesce(p_siglas, ''), '\s+', ' ', 'g')), ''), siglas),
           perfil_completo = nombre is not null
     where cuenta_id = p_cuenta and marca = p_marca;
  end if;
  return v_creado;
end;
$$;
revoke all on function public.registrar_perfil(uuid, text, text, text, text, boolean, text) from public, anon, authenticated;
grant execute on function public.registrar_perfil(uuid, text, text, text, text, boolean, text) to service_role, kiron_api;

-- 4. Panel de usuarios -------------------------------------------------------------------------------------------------
-- Cambia el tipo de retorno: hay que borrarlas y crearlas de nuevo. Misma firma y mismos permisos.
drop function public.admin_usuarios(text, text, text, text, integer, integer);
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
  siglas text,
  total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with b as (select nullif(lower(btrim(coalesce(p_buscar, ''))), '') as q)
  select v.cuenta_id, v.correo, v.nombre, v.cedula, v.nivel, v.rol, v.perfil_completo, v.origen,
         v.registrado_en, v.ultimo_acceso, v.wp_pendiente, p.siglas, count(*) over () as total
    from legado.v_admin_usuarios v
    join public.perfiles p on p.cuenta_id = v.cuenta_id and p.marca = v.marca
    cross join b
   where v.marca = p_marca
     and (b.q is null
          or lower(v.correo) like '%' || b.q || '%'
          or lower(coalesce(v.nombre, '')) like '%' || b.q || '%'
          or v.cedula = b.q
          or lower(p.siglas) = b.q)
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

drop function public.admin_usuario(text, uuid);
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
  webinars bigint,
  siglas text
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
         (select count(*) from public.webinar_registros r where r.cuenta_id = v.cuenta_id),
         p.siglas
    from legado.v_admin_usuarios v
    join public.perfiles p on p.cuenta_id = v.cuenta_id and p.marca = v.marca
    left join legado.usuarios u on u.cuenta_id = v.cuenta_id and u.marca = v.marca
   where v.marca = p_marca and v.cuenta_id = p_cuenta;
$$;

revoke all on function public.admin_usuarios(text, text, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.admin_usuario(text, uuid) from public, anon, authenticated;
grant execute on function public.admin_usuarios(text, text, text, text, integer, integer) to service_role, kiron_api;
grant execute on function public.admin_usuario(text, uuid) to service_role, kiron_api;
