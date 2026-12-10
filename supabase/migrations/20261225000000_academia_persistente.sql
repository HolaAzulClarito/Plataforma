-- Academia persistente (decisión del 10/12/2026, ADR-012). Las inscripciones, el avance de lecciones, los intentos de
-- examen, las solicitudes de intento adicional y los puntos del Club MVZ de las cuentas reales se guardaban solo en la
-- memoria de la API y se perdían en cada reinicio.
--   1. public.academia_registros: un registro por (marca, colección, clave) con el dato en jsonb. Es la fuente de verdad;
--      la API lo carga al arrancar y guarda lo que cambia después de cada petición. Solo cuentas reales (cuenta_id);
--      al borrar la cuenta (H-024) se borran sus registros.
--   2. public.emitir_constancia_curso: emite la constancia de un curso o diplomado aprobado, con el folio de la secuencia
--      de constancias y el diseño asignado al curso. Una por cuenta y curso. kiron_api no escribe en constancias.
-- Idempotente.

-- 1. Registros de la academia -----------------------------------------------------------------------------------------
create table if not exists public.academia_registros (
  marca           text        not null references public.marcas (id),
  coleccion       text        not null check (coleccion in ('inscripciones', 'avance', 'intentos', 'solicitudes', 'extra', 'puntos', 'movimientos', 'canjeados')),
  clave           text        not null check (length(clave) between 1 and 200),
  cuenta_id       uuid        not null references auth.users (id) on delete cascade,
  datos           jsonb       not null,
  actualizado_en  timestamptz not null default now(),
  primary key (marca, coleccion, clave)
);
create index if not exists academia_registros_cuenta_idx on public.academia_registros (cuenta_id);

alter table public.academia_registros enable row level security;
revoke all on public.academia_registros from public, anon, authenticated;
grant all on public.academia_registros to service_role;
grant select, insert, update, delete on public.academia_registros to kiron_api;
drop policy if exists kiron_api_lectura on public.academia_registros;
create policy kiron_api_lectura on public.academia_registros for select to kiron_api using (true);
drop policy if exists kiron_api_alta on public.academia_registros;
create policy kiron_api_alta on public.academia_registros for insert to kiron_api with check (true);
drop policy if exists kiron_api_edicion on public.academia_registros;
create policy kiron_api_edicion on public.academia_registros for update to kiron_api using (true) with check (true);
drop policy if exists kiron_api_borrado on public.academia_registros;
create policy kiron_api_borrado on public.academia_registros for delete to kiron_api using (true);

-- 2. Constancias de curso ---------------------------------------------------------------------------------------------
create unique index if not exists constancias_academia_unica on public.constancias (marca, cuenta_id, ref) where origen = 'academia';

create or replace function public.emitir_constancia_curso(p_marca text, p_cuenta uuid, p_tipo text, p_ref text, p_titulo text, p_ahora timestamptz)
returns table (folio text, plantilla text, fecha text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_marca is null or p_cuenta is null or p_ref is null or p_titulo is null or p_ahora is null then
    raise exception 'datos incompletos';
  end if;
  if p_tipo is null or p_tipo not in ('curso', 'diplomado') then
    raise exception 'tipo inválido';
  end if;
  if not exists (select 1 from public.constancias c where c.marca = p_marca and c.cuenta_id = p_cuenta and c.ref = p_ref and c.origen = 'academia') then
    insert into public.constancias (folio, cuenta_id, marca, tipo, ref, titulo, fecha, origen, plantilla)
    values (
      'KI-' || to_char(p_ahora at time zone 'America/Mexico_City', 'YYYY') || '-' || lpad(nextval('public.constancias_folio_seq')::text, 6, '0'),
      p_cuenta, p_marca, p_tipo, p_ref, p_titulo, (p_ahora at time zone 'America/Mexico_City')::date, 'academia',
      (select ac.plantilla_constancia from public.academia_cursos ac where ac.marca = p_marca and ac.slug = p_ref)
    )
    on conflict do nothing;
  end if;
  return query
    select c.folio, c.plantilla, to_char(c.fecha, 'DD/MM/YYYY')
      from public.constancias c
     where c.marca = p_marca and c.cuenta_id = p_cuenta and c.ref = p_ref and c.origen = 'academia';
end;
$$;

revoke all on function public.emitir_constancia_curso(text, uuid, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.emitir_constancia_curso(text, uuid, text, text, text, timestamptz) to kiron_api, service_role;
