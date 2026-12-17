-- Categorías de productos administrables (17/12/2026, ADR-017).
-- 1. kiron_api da de alta y borra categorías. No las renombra: no tiene UPDATE.
-- 2. Un producto puede quedarse sin categoría (null): pasa al quitársela o al borrar la única que tenía.
grant insert, delete on public.categorias to kiron_api;

drop policy if exists kiron_api_alta on public.categorias;
create policy kiron_api_alta on public.categorias for insert to kiron_api with check (true);
drop policy if exists kiron_api_baja on public.categorias;
create policy kiron_api_baja on public.categorias for delete to kiron_api using (true);

alter table public.productos alter column categoria drop not null;
