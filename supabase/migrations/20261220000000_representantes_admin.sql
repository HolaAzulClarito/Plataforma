-- Representantes administrables (10/12/2026).
--
-- La página /representantes lee public.zonas_representacion y public.representantes (20261201000000_catalogo.sql). Desde
-- ahora el equipo de Kirón las edita en /admin/representantes: PUT /api/admin/representantes reemplaza zonas y personas en
-- una sola transacción, detrás de requireSession("admin"). Como en productos (20261204000100_productos_admin.sql),
-- kiron_api recibe escritura sobre esas dos tablas y nada más; anon y authenticated siguen sin ninguna política.

grant insert, update, delete on public.zonas_representacion, public.representantes to kiron_api;

do $$
declare t text;
begin
  foreach t in array array['zonas_representacion', 'representantes'] loop
    execute format('drop policy if exists kiron_api_alta on public.%I', t);
    execute format('create policy kiron_api_alta on public.%I for insert to kiron_api with check (true)', t);
    execute format('drop policy if exists kiron_api_edicion on public.%I', t);
    execute format('create policy kiron_api_edicion on public.%I for update to kiron_api using (true) with check (true)', t);
    execute format('drop policy if exists kiron_api_baja on public.%I', t);
    execute format('create policy kiron_api_baja on public.%I for delete to kiron_api using (true)', t);
  end loop;
end $$;
