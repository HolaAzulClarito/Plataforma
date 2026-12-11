-- Cambiar la plantilla horizontal de un curso o webinar (decisión del 11/12/2026).
-- public.admin_reemplazar_plantilla_constancia deja el diseño p_clave como plantilla del curso o webinar p_ref y se lo da a
-- TODAS sus constancias ya emitidas, tengan o no diseño: la plantilla se cambia para corregir faltas de ortografía o datos,
-- y las emitidas deben salir corregidas. El folio, el titular y la fecha no cambian. Devuelve cuántas constancias emitidas
-- cambiaron de diseño. A diferencia de admin_asignar_diseno_constancia (galería de diseños), solo toca este curso o webinar.
-- Solo kiron_api y service_role ejecutan la función; la API la llama detrás de requireSession("admin"). Idempotente.

create or replace function public.admin_reemplazar_plantilla_constancia(p_marca text, p_grupo text, p_ref text, p_clave text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo text;
  v_n integer;
begin
  select pc.tipo into v_tipo from public.plantillas_constancia pc where pc.marca = p_marca and pc.clave = p_clave;
  if v_tipo is null then
    raise exception 'diseño inexistente';
  end if;
  if p_grupo is null or p_grupo not in ('cursos', 'webinars') or (p_grupo = 'webinars') <> (v_tipo = 'webinar') then
    raise exception 'grupo inválido';
  end if;

  if p_grupo = 'webinars' then
    update public.webinars w set plantilla_constancia = p_clave where w.marca = p_marca and w.slug = p_ref;
  else
    update public.academia_cursos ac set plantilla_constancia = p_clave where ac.marca = p_marca and ac.slug = p_ref;
  end if;

  update public.constancias c set plantilla = p_clave
   where (c.marca = p_marca or c.marca is null)
     and c.ref = p_ref
     and c.plantilla is distinct from p_clave
     and case when p_grupo = 'webinars' then c.tipo = 'webinar' else c.tipo in ('curso', 'diplomado') end;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.admin_reemplazar_plantilla_constancia(text, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_reemplazar_plantilla_constancia(text, text, text, text) to kiron_api, service_role;
