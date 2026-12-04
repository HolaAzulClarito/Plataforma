-- ADR-009: productos administrables desde el panel (estilo e-commerce).
-- 1. Columnas nuevas, todas con default o nulas: los productos existentes y supabase/seed.sql no cambian.
-- 2. kiron_api puede dar de alta, editar y borrar SOLO en public.productos. El resto del catálogo sigue de solo lectura.

alter table public.productos
  add column if not exists descripcion_corta text,
  add column if not exists imagenes          text[] not null default '{}',
  add column if not exists categorias_extra  text[] not null default '{}',
  add column if not exists inventario        text not null default 'in_stock',
  add column if not exists existencias       integer,
  add column if not exists sku               text,
  add column if not exists estado            text not null default 'published',
  add column if not exists publicado_en      timestamptz;

alter table public.productos drop constraint if exists productos_inventario_check;
alter table public.productos add constraint productos_inventario_check check (inventario in ('in_stock', 'out_of_stock', 'on_backorder'));
alter table public.productos drop constraint if exists productos_estado_check;
alter table public.productos add constraint productos_estado_check check (estado in ('published', 'draft'));
alter table public.productos drop constraint if exists productos_existencias_check;
alter table public.productos add constraint productos_existencias_check check (existencias is null or existencias >= 0);

create unique index if not exists productos_sku_idx on public.productos (sku) where sku is not null;
create index if not exists productos_estado_idx on public.productos (estado);

grant insert, update, delete on public.productos to kiron_api;

-- RLS sigue activo: una política explícita por operación, solo para kiron_api.
drop policy if exists kiron_api_alta on public.productos;
create policy kiron_api_alta on public.productos for insert to kiron_api with check (true);
drop policy if exists kiron_api_edicion on public.productos;
create policy kiron_api_edicion on public.productos for update to kiron_api using (true) with check (true);
drop policy if exists kiron_api_baja on public.productos;
create policy kiron_api_baja on public.productos for delete to kiron_api using (true);
