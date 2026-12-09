-- Webinars por Facebook Live (aclaración del 09/12/2026): los inscritos no entran a Zoom; ven la transmisión en vivo en la
-- página de Facebook de la marca. La liga se manda por correo a los inscritos y se muestra en la página del webinar a quien
-- está registrado (la página de Facebook es pública: no es un dato privado como la liga de Zoom).
--   1. facebook_url y modo 'facebook', que exige su liga. 'zoom' se conserva para los eventos que ya lo usan.
--   2. Constancia de webinar disponible a partir del día siguiente al webinar, desde las 8:00 a.m. del centro de México
--      (antes: al concluir). Se reemplaza public.emitir_constancias_webinar con la misma firma y los mismos permisos.
-- Idempotente.

-- 1. Facebook Live ---------------------------------------------------------------------------------------------------
alter table public.webinars add column if not exists facebook_url text
  check (length(facebook_url) <= 500
         and facebook_url ~ '^https://(((www|m|web)\.)?(facebook|fb)\.com|fb\.watch)/[A-Za-z0-9._~%/?=&#+-]+$');

alter table public.webinars drop constraint if exists webinars_modo_check;
alter table public.webinars add constraint webinars_modo_check check (modo in ('cloudflare', 'youtube', 'zoom', 'facebook'));

alter table public.webinars drop constraint if exists webinars_facebook_check;
alter table public.webinars add constraint webinars_facebook_check check (modo <> 'facebook' or facebook_url is not null);

-- 2. Constancia desde el día siguiente a las 8:00 a.m. ---------------------------------------------------------------
create or replace function public.emitir_constancias_webinar(p_marca text, p_cuenta uuid, p_ahora timestamptz)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nuevas integer;
begin
  if p_marca is null or p_cuenta is null or p_ahora is null then
    return 0;
  end if;
  insert into public.constancias (folio, cuenta_id, marca, tipo, ref, titulo, fecha, origen)
  select 'KI-' || to_char(p_ahora at time zone 'America/Mexico_City', 'YYYY') || '-'
           || lpad(nextval('public.constancias_folio_seq')::text, 6, '0'),
         r.cuenta_id, w.marca, 'webinar', w.slug, w.titulo, (w.inicio at time zone 'America/Mexico_City')::date, 'webinar'
    from public.webinar_registros r
    join public.webinars w on w.id = r.webinar_id
   where r.cuenta_id = p_cuenta
     and w.marca = p_marca
     -- Día siguiente al webinar (en el centro de México), 8:00 a.m.
     and p_ahora >= ((((w.inicio at time zone 'America/Mexico_City')::date + 1) + time '08:00') at time zone 'America/Mexico_City')
     and not exists (
       select 1 from public.constancias c
        where c.marca = w.marca and c.cuenta_id = r.cuenta_id and c.tipo = 'webinar' and c.ref = w.slug and c.origen <> 'migrada')
   order by w.inicio
  on conflict do nothing;
  get diagnostics v_nuevas = row_count;
  return v_nuevas;
end;
$$;

revoke all on function public.emitir_constancias_webinar(text, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.emitir_constancias_webinar(text, uuid, timestamptz) to kiron_api;
