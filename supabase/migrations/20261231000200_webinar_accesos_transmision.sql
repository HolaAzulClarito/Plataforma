-- Conteo de médicos que entran a la transmisión en vivo (Facebook Live) desde la landing del webinar.
alter table public.webinar_registros
  add column if not exists entro_transmision_en timestamptz;

grant update on public.webinar_registros to kiron_api;

drop policy if exists kiron_api_edicion on public.webinar_registros;
create policy kiron_api_edicion on public.webinar_registros for update to kiron_api using (true) with check (true);
