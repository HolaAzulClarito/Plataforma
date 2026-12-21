-- K-20: categoría o especialidad y especie de cada webinar, para buscar y filtrar las grabaciones.
-- categoria: texto libre (p. ej. Parasitología); null = sin categoría.
-- especie: perro, gato o ambos; null = sin especificar.
-- La API lee las dos columnas de forma tolerante (to_jsonb), así que funciona antes y después de aplicar esta migración.

alter table public.webinars add column if not exists categoria text;
alter table public.webinars add column if not exists especie text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'webinars_especie_check') then
    alter table public.webinars
      add constraint webinars_especie_check check (especie is null or especie in ('perro', 'gato', 'ambos'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'webinars_categoria_largo') then
    alter table public.webinars
      add constraint webinars_categoria_largo check (categoria is null or char_length(categoria) <= 60);
  end if;
end $$;
