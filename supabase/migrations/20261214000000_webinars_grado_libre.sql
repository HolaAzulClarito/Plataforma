-- Grado del ponente libre (09/12/2026): solo mayúsculas (con acentos y Ñ), puntos y espacios sencillos,
-- hasta 30 caracteres. Ejemplos: MVZ, DRA., MV. MSC., M. EN C. La misma regla vive en packages/shared (esGradoPonente).
-- Los grados existentes se pasan a mayúsculas antes de cambiar la restricción.
alter table public.webinars drop constraint if exists webinars_grado_check;
update public.webinars set grado = upper(grado) where grado <> upper(grado);
alter table public.webinars
  add constraint webinars_grado_check
  check (length(grado) <= 30 and grado ~ '^[A-ZÁÉÍÓÚÜÑ.]+( [A-ZÁÉÍÓÚÜÑ.]+)*$');
