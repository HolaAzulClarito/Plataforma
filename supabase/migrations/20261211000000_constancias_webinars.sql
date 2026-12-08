-- Constancias de webinars con sesión real (decisión del 08/12/2026): todo médico registrado a un webinar recibe su
-- constancia cuando el webinar concluye, haya entrado a la reunión de Zoom o no. Aparece en su panel.
--   1. public.constancias gana marca (las tres marcas comparten la base; null = migrada sin marca asignada).
--   2. Folios KI-AAAA-NNNNNN de una secuencia: nunca se repiten ni se reutilizan.
--   3. Una constancia emitida por la plataforma por (marca, cuenta, tipo, ref). Las migradas pueden repetirse
--      (constancias dobles de WordPress, decisión 0.4 del plan de migración).
--   4. kiron_api solo LEE constancias. La emisión va por public.emitir_constancias_webinar (security definer), que solo
--      crea constancias de webinar para registros de esa cuenta en webinars ya concluidos: con la llave de la API no se
--      puede escribir una constancia arbitraria.
--   5. cuenta_id sigue con ON DELETE SET NULL (H-024): borrar la cuenta no borra la constancia.
-- Idempotente.

-- 1. Marca -----------------------------------------------------------------------------------------------------------
alter table public.constancias add column if not exists marca text references public.marcas (id);

-- 2. Folios ----------------------------------------------------------------------------------------------------------
create sequence if not exists public.constancias_folio_seq;
revoke all on sequence public.constancias_folio_seq from public, anon, authenticated;

-- 3. Una emitida por cuenta y webinar --------------------------------------------------------------------------------
create unique index if not exists constancias_emitida_unica_idx
  on public.constancias (marca, cuenta_id, tipo, ref) where origen <> 'migrada';

-- 4. Lectura para kiron_api ------------------------------------------------------------------------------------------
grant select on public.constancias to kiron_api;
drop policy if exists kiron_api_lectura on public.constancias;
create policy kiron_api_lectura on public.constancias for select to kiron_api using (true);

-- Emisión. p_ahora lo manda la API (su reloj; las pruebas lo fijan). Devuelve cuántas constancias nuevas emitió.
-- Fecha de la constancia = día del webinar en el centro de México. El título es el del webinar al emitirla y ya no cambia.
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
     and w.inicio + make_interval(mins => w.duracion) <= p_ahora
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
