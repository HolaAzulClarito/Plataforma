-- Teléfono y foto de perfil del médico (15/12/2026). Se editan en /panel/perfil.
--
-- 1. public.perfiles gana dos columnas opcionales:
--      telefono  solo dígitos, con "+" opcional al inicio (10 a 15 dígitos; lo normaliza TelefonoSchema de @kiron/shared).
--      foto      ruta en el bucket "avatares" (<marca>/<cuenta>/foto-<aleatorio>.<ext>) o, en cuentas migradas, la URL
--                absoluta que traía WordPress. Sin Storage configurado (pruebas) puede ser un data URL pequeño.
--    Al borrar la cuenta o el perfil se van con la fila (cascada de 20261202000200); el archivo en Storage lo borra la API.
-- 2. kiron_api puede actualizar esas dos columnas (además de las de 20261204000200_auth_kiron_api.sql).
-- 3. Bucket público "avatares": la ruta lleva la cuenta y un sufijo aleatorio, no el nombre ni el correo.
-- 4. Datos del export de WordPress (legado.usuarios, misma marca y cuenta ligada): teléfono o, si no hay, WhatsApp; foto
--    solo si es una URL http(s). Se copian al perfil que ya existe, al crear uno nuevo y al ligar la cuenta en el primer
--    inicio de sesión. Nunca pisan lo que la persona haya capturado.

-- 1. Columnas ----------------------------------------------------------------------------------------------------------
alter table public.perfiles add column if not exists telefono text
  check (telefono is null or telefono ~ '^\+?[0-9]{10,15}$');
alter table public.perfiles add column if not exists foto text
  check (foto is null or length(foto) <= 400000);

-- 2. Permisos ----------------------------------------------------------------------------------------------------------
grant update (telefono, foto) on public.perfiles to kiron_api;

-- 3. Storage -----------------------------------------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('avatares', 'avatares', true, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
    on conflict (id) do nothing;
  end if;
end;
$$;

-- 4. Datos del export de WordPress ------------------------------------------------------------------------------------
-- Teléfono (o WhatsApp) normalizado y foto http(s) de la fila de legado.usuarios ligada a la cuenta en esa marca.
create or replace function legado.contacto_legado(p_cuenta uuid, p_marca text)
returns table (telefono text, foto text)
language sql
stable
security definer
set search_path = ''
as $$
  select case when t.tel ~ '^\+?[0-9]{10,15}$' then t.tel end,
         case when u.foto_url ~* '^https?://' then u.foto_url end
    from legado.usuarios u
    cross join lateral (
      select nullif(regexp_replace(coalesce(nullif(btrim(u.telefono), ''), btrim(u.whatsapp), ''), '[^0-9+]', '', 'g'), '') as tel
    ) t
   where u.cuenta_id = p_cuenta and u.marca = p_marca
   limit 1;
$$;
revoke all on function legado.contacto_legado(uuid, text) from public, anon, authenticated;

-- Al crear un perfil (registro, migración de constancias, alta desde el administrador): toma lo del export si falta.
create or replace function public.tr_perfiles_contacto_legado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  if new.telefono is null or new.foto is null then
    select * into c from legado.contacto_legado(new.cuenta_id, new.marca);
    if found then
      new.telefono := coalesce(new.telefono, c.telefono);
      new.foto := coalesce(new.foto, c.foto);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.tr_perfiles_contacto_legado() from public, anon, authenticated;
drop trigger if exists perfiles_contacto_legado on public.perfiles;
create trigger perfiles_contacto_legado
  before insert on public.perfiles
  for each row execute function public.tr_perfiles_contacto_legado();

-- Al ligar la cuenta de WordPress con una cuenta de la plataforma (primer inicio de sesión): completa el perfil existente.
create or replace function legado.tr_usuarios_contacto_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  if new.cuenta_id is not null and new.cuenta_id is distinct from old.cuenta_id then
    select * into c from legado.contacto_legado(new.cuenta_id, new.marca);
    if found then
      update public.perfiles p
         set telefono = coalesce(p.telefono, c.telefono),
             foto = coalesce(p.foto, c.foto)
       where p.cuenta_id = new.cuenta_id and p.marca = new.marca
         and ((p.telefono is null and c.telefono is not null) or (p.foto is null and c.foto is not null));
    end if;
  end if;
  return new;
end;
$$;
revoke all on function legado.tr_usuarios_contacto_perfil() from public, anon, authenticated;
drop trigger if exists usuarios_contacto_perfil on legado.usuarios;
create trigger usuarios_contacto_perfil
  after update of cuenta_id on legado.usuarios
  for each row execute function legado.tr_usuarios_contacto_perfil();

-- Llenado inicial de los perfiles que ya existen. No pisa lo que la persona haya capturado.
update public.perfiles p
   set telefono = coalesce(p.telefono, c.telefono),
       foto = coalesce(p.foto, c.foto)
  from legado.usuarios u
  cross join lateral legado.contacto_legado(u.cuenta_id, u.marca) c
 where u.cuenta_id = p.cuenta_id
   and u.marca = p.marca
   and ((p.telefono is null and c.telefono is not null) or (p.foto is null and c.foto is not null));
