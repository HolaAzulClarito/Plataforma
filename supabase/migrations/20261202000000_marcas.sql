-- Marcas que comparten la plataforma (ADR-008, plan de migración 1.2.1).
-- La usan el esquema legado y public.perfiles: una misma persona puede tener cuenta en varias marcas.
-- RLS activo y sin políticas: solo el servidor (rol dueño o service_role) lee esta tabla.

create table if not exists public.marcas (
  id      text primary key check (id in ('kiron', 'petspharma', 'vetspharma')),
  nombre  text not null,
  -- [FALTA DATO] dominios de Pet's Pharma y Vets Pharma.
  dominio text
);

insert into public.marcas (id, nombre, dominio) values
  ('kiron', 'Laboratorios Kirón', 'kironmexico.com'),
  ('petspharma', 'Pet''s Pharma', null),
  ('vetspharma', 'Vets Pharma', null)
on conflict (id) do nothing;

alter table public.marcas enable row level security;
