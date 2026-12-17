-- Nombre, correo y registro de varias cuentas a la vez, para la administración de la academia (17/12/2026): calificaciones,
-- inscripciones, intentos, solicitudes, alumnos y reportes. Se buscan por id o por correo. Solo cuentas con perfil en la
-- marca. kiron_api no lee auth.users: esta función es la vía, y la API solo la llama detrás de requireSession("admin").
create or replace function public.admin_personas(p_marca text, p_cuentas uuid[], p_correos text[] default '{}')
returns table (cuenta_id uuid, correo text, nombre text, registrado_en timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select v.cuenta_id, v.correo, nullif(btrim(v.nombre), ''), v.registrado_en
    from legado.v_admin_usuarios v
   where v.marca = p_marca
     and (v.cuenta_id = any(p_cuentas) or lower(v.correo) = any(p_correos));
$$;
revoke all on function public.admin_personas(text, uuid[], text[]) from public, anon, authenticated;
grant execute on function public.admin_personas(text, uuid[], text[]) to service_role, kiron_api;
