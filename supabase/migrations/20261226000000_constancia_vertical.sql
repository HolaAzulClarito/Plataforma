-- Constancia de cada curso o webinar en dos versiones (decisión del 10/12/2026, ADR-014).
-- La horizontal es la de siempre (webinars.plantilla_constancia, academia_cursos.plantilla_constancia): con ella se
-- emiten las constancias. La vertical es opcional: el médico la puede elegir al descargar, y se dibuja con la plantilla
-- vertical vigente del curso o webinar (no se copia a la constancia).
--   1. plantilla_constancia_vertical en public.webinars y public.academia_cursos.
--   2. public.admin_diseno_vertical: pone o quita la plantilla vertical de un curso o webinar. Solo acepta diseños del
--      grupo (curso o webinar) más altos que anchos.
-- Solo kiron_api y service_role ejecutan la función; la API la llama detrás de requireSession("admin"). Idempotente.

-- 1. Columnas ---------------------------------------------------------------------------------------------------------
alter table public.webinars add column if not exists plantilla_constancia_vertical text
  check (plantilla_constancia_vertical ~ '^[a-z0-9_]{1,60}$');
alter table public.academia_cursos add column if not exists plantilla_constancia_vertical text
  check (plantilla_constancia_vertical ~ '^[a-z0-9_]{1,60}$');

-- 2. Asignación -------------------------------------------------------------------------------------------------------
-- p_clave null = quitar la versión vertical. Devuelve true si el curso o webinar existe en la marca.
create or replace function public.admin_diseno_vertical(p_marca text, p_grupo text, p_ref text, p_clave text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo text;
  v_ancho integer;
  v_alto integer;
  v_n integer;
begin
  if p_grupo is null or p_grupo not in ('cursos', 'webinars') then
    raise exception 'grupo inválido';
  end if;
  if p_clave is not null then
    select pc.tipo, pc.ancho, pc.alto into v_tipo, v_ancho, v_alto
      from public.plantillas_constancia pc where pc.marca = p_marca and pc.clave = p_clave;
    if v_tipo is null then
      raise exception 'diseño inexistente';
    end if;
    if (p_grupo = 'webinars') <> (v_tipo = 'webinar') then
      raise exception 'grupo inválido';
    end if;
    if v_alto <= v_ancho then
      raise exception 'la plantilla vertical debe ser más alta que ancha';
    end if;
  end if;

  if p_grupo = 'webinars' then
    update public.webinars w set plantilla_constancia_vertical = p_clave where w.marca = p_marca and w.slug = p_ref;
  else
    update public.academia_cursos ac set plantilla_constancia_vertical = p_clave where ac.marca = p_marca and ac.slug = p_ref;
  end if;
  get diagnostics v_n = row_count;
  return v_n > 0;
end;
$$;

revoke all on function public.admin_diseno_vertical(text, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_diseno_vertical(text, text, text, text) to kiron_api, service_role;
