-- Etapa 2, Bloque 2: permisos de kiron_api para la autenticación real (ADR-008, plan de migración 3.3).
-- La API valida la sesión y decide sobre qué cuenta y marca actúa; aquí solo se le da lo mínimo para hacerlo.
--   1. legado: USAGE del esquema y EXECUTE de las dos funciones de contraseñas de WordPress. Sin acceso a sus tablas.
--   2. public.perfiles: SELECT y UPDATE solo de nombre, cedula, nivel, perfil_completo y actualizado_en (nunca rol ni marca).
--   3. public.intentos_login: INSERT y SELECT (bloqueo de H-002). Sin DELETE: la limpieza va por función.
--   4. Al migrar una contraseña de WordPress se borra su hash (hash = null) y una nueva carga no lo vuelve a escribir.
--   5. perfiles.actualizado_en se actualiza solo en cada UPDATE.
--   6. public.limpiar_intentos_login(p_dias) borra los intentos con más de p_dias días.
-- H-024 no cambia: anonimizar una cuenta sigue borrando sus filas de password_legado y kiron_api no puede anonimizar.

-- 1. Contraseñas de WordPress --------------------------------------------------------------------------------------
grant usage on schema legado to kiron_api;
grant execute on function legado.legado_hashes_por_email(text) to kiron_api;
grant execute on function legado.legado_marcar_migrado(text, bigint) to kiron_api;

-- El hash solo puede faltar en una contraseña ya migrada.
alter table legado.password_legado alter column hash drop not null;
alter table legado.password_legado drop constraint if exists password_legado_hash_check;
alter table legado.password_legado add constraint password_legado_hash_check check (hash is not null or migrado_en is not null);

-- Marca como migrada y borra el hash: a partir de aquí manda la contraseña de Supabase Auth.
create or replace function legado.legado_marcar_migrado(p_marca text, p_wp_id bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update legado.password_legado set migrado_en = now(), hash = null
   where marca = p_marca and wp_id = p_wp_id and migrado_en is null;
$$;
revoke all on function legado.legado_marcar_migrado(text, bigint) from public, anon, authenticated;
grant execute on function legado.legado_marcar_migrado(text, bigint) to service_role, kiron_api;

-- importar-legado.mjs hace upsert de (email, formato, hash). En una fila ya migrada se conserva migrado_en y el hash
-- sigue vacío: la contraseña de WordPress no regresa en el corte final.
create or replace function legado.tr_password_migrada()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.migrado_en is not null then
    new.migrado_en := old.migrado_en;
    new.hash := null;
  end if;
  return new;
end;
$$;
revoke all on function legado.tr_password_migrada() from public, anon, authenticated;
drop trigger if exists password_migrada on legado.password_legado;
create trigger password_migrada
  before update on legado.password_legado
  for each row execute function legado.tr_password_migrada();

-- 2. Perfiles ------------------------------------------------------------------------------------------------------
grant select on public.perfiles to kiron_api;
grant update (nombre, cedula, nivel, perfil_completo, actualizado_en) on public.perfiles to kiron_api;

drop policy if exists kiron_api_lectura on public.perfiles;
create policy kiron_api_lectura on public.perfiles for select to kiron_api using (true);
drop policy if exists kiron_api_edicion on public.perfiles;
create policy kiron_api_edicion on public.perfiles for update to kiron_api using (true) with check (true);

create or replace function public.tr_perfiles_actualizado_en()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;
revoke all on function public.tr_perfiles_actualizado_en() from public, anon, authenticated;
drop trigger if exists perfiles_actualizado_en on public.perfiles;
create trigger perfiles_actualizado_en
  before update on public.perfiles
  for each row execute function public.tr_perfiles_actualizado_en();

-- 3. Intentos de login ---------------------------------------------------------------------------------------------
grant select, insert on public.intentos_login to kiron_api;

drop policy if exists kiron_api_lectura on public.intentos_login;
create policy kiron_api_lectura on public.intentos_login for select to kiron_api using (true);
drop policy if exists kiron_api_alta on public.intentos_login;
create policy kiron_api_alta on public.intentos_login for insert to kiron_api with check (true);

-- 6. Limpieza: borra intentos con más de p_dias días (por defecto 30) y devuelve cuántos borró.
--    p_dias menor a 1 o nulo se rechaza, para no vaciar la tabla por error.
create or replace function public.limpiar_intentos_login(p_dias integer default 30)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_borrados integer;
begin
  if p_dias is null or p_dias < 1 then
    raise exception 'p_dias debe ser 1 o más';
  end if;
  delete from public.intentos_login where creado_en < now() - make_interval(days => p_dias);
  get diagnostics v_borrados = row_count;
  return v_borrados;
end;
$$;
revoke all on function public.limpiar_intentos_login(integer) from public, anon, authenticated;
grant execute on function public.limpiar_intentos_login(integer) to service_role, kiron_api;
