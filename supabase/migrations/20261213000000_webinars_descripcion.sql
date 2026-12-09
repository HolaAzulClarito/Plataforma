-- Descripción del webinar en español e inglés (09/12/2026), como el cuerpo del evento en WordPress.
-- Opcional; si falta la versión en inglés, el sitio muestra la de español.
alter table public.webinars
  add column if not exists descripcion    text check (length(descripcion) between 1 and 4000),
  add column if not exists descripcion_en text check (length(descripcion_en) between 1 and 4000);
