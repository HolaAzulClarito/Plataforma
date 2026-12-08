-- Webinars por Zoom (decisión del 08/12/2026): las sesiones en vivo se hacen en Zoom y la liga se manda por correo a los
-- médicos registrados. La transmisión dentro del sitio (Cloudflare Stream / YouTube en vivo) deja de usarse para eventos
-- nuevos; las grabaciones siguen en YouTube.
--   - zoom_url: liga de la reunión. Privada: solo la ven el equipo (admin) y, por correo, los registrados. Nunca se
--     devuelve en rutas públicas.
--   - modo 'zoom': un evento en modo zoom exige su liga.
-- Idempotente. kiron_api ya tiene permisos de tabla sobre public.webinars (20261209000000).

alter table public.webinars add column if not exists zoom_url text
  check (length(zoom_url) <= 500 and zoom_url ~ '^https://([a-z0-9-]+\.)*zoom\.us/(j|w|my)/[A-Za-z0-9._-]+(\?[A-Za-z0-9=&._%-]*)?$');

alter table public.webinars drop constraint if exists webinars_modo_check;
alter table public.webinars add constraint webinars_modo_check check (modo in ('cloudflare', 'youtube', 'zoom'));

alter table public.webinars drop constraint if exists webinars_zoom_check;
alter table public.webinars add constraint webinars_zoom_check check (modo <> 'zoom' or zoom_url is not null);
