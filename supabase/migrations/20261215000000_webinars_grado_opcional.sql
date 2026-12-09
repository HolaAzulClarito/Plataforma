-- Grado del ponente opcional (09/12/2026): algunos webinars migrados de WordPress no traen grado del ponente (por
-- ejemplo, "Juez Arturo Ampudia" o "Maestro en Psicoterapia Humanista") y no se inventa. Vacío = sin grado; la plataforma
-- muestra solo el nombre. Con valor, la misma regla de 20261214000000: mayúsculas, puntos y espacios, hasta 30.
-- Idempotente.
alter table public.webinars drop constraint if exists webinars_grado_check;
alter table public.webinars add constraint webinars_grado_check
  check (grado = '' or (length(grado) <= 30 and grado ~ '^[A-ZÁÉÍÓÚÜÑ.]+( [A-ZÁÉÍÓÚÜÑ.]+)*$'));
