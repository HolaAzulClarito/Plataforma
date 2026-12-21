-- Registrados de un webinar con sus datos de contacto, para la exportación del administrador (K-22, 21/12/2026):
-- nombre, correo, teléfono y país. kiron_api no lee auth.users ni legado.usuarios: esta función es la vía, y la API solo
-- la llama detrás de requireSession("admin"). Por orden de registro. eliminada = la cuenta se borró (H-024): sin datos.
-- El país solo existe en las cuentas migradas de WordPress (legado.usuarios); las nuevas lo dejan vacío.
create or replace function public.admin_webinar_registrados(p_marca text, p_webinar uuid)
returns table (nombre text, correo text, telefono text, pais text, eliminada boolean, registrado_en timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(btrim(p.nombre), ''),
         a.email::text,
         p.telefono,
         nullif(btrim(u.pais), ''),
         r.cuenta_id is null,
         r.registrado_en
    from public.webinar_registros r
    join public.webinars w on w.id = r.webinar_id and w.marca = p_marca
    left join public.perfiles p on p.cuenta_id = r.cuenta_id and p.marca = p_marca
    left join auth.users a on a.id = r.cuenta_id
    left join legado.usuarios u on u.cuenta_id = r.cuenta_id and u.marca = p_marca
   where r.webinar_id = p_webinar
   order by r.registrado_en, r.id;
$$;

revoke all on function public.admin_webinar_registrados(text, uuid) from public, anon, authenticated;
grant execute on function public.admin_webinar_registrados(text, uuid) to service_role, kiron_api;
