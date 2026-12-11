-- Borrar diseños de constancia sin emitir (decisión del 10/12/2026).
-- public.admin_borrar_diseno_constancia borra un diseño que todavía no tiene constancias emitidas: lo quita de los
-- webinars y cursos que lo usaban (horizontal y vertical, vuelven al diseño por defecto o a solo horizontal) y devuelve la
-- ruta de su imagen para que la API la borre de Storage. Con constancias emitidas no se borra: su diseño se dibuja al
-- abrirlas. null si el diseño no existe en la marca.
-- Solo kiron_api y service_role ejecutan la función; la API la llama detrás de requireSession("admin"). Idempotente.

create or replace function public.admin_borrar_diseno_constancia(p_marca text, p_clave text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ruta text;
begin
  select pc.imagen_ruta into v_ruta from public.plantillas_constancia pc where pc.marca = p_marca and pc.clave = p_clave;
  if v_ruta is null then
    return null;
  end if;
  if exists (select 1 from public.constancias c where c.plantilla = p_clave and (c.marca = p_marca or c.marca is null)) then
    raise exception 'el diseño ya tiene constancias emitidas';
  end if;

  update public.webinars w set plantilla_constancia = null where w.marca = p_marca and w.plantilla_constancia = p_clave;
  update public.webinars w set plantilla_constancia_vertical = null where w.marca = p_marca and w.plantilla_constancia_vertical = p_clave;
  update public.academia_cursos ac set plantilla_constancia = null where ac.marca = p_marca and ac.plantilla_constancia = p_clave;
  update public.academia_cursos ac set plantilla_constancia_vertical = null where ac.marca = p_marca and ac.plantilla_constancia_vertical = p_clave;
  delete from public.plantillas_constancia pc where pc.marca = p_marca and pc.clave = p_clave;
  return v_ruta;
end;
$$;

revoke all on function public.admin_borrar_diseno_constancia(text, text) from public, anon, authenticated;
grant execute on function public.admin_borrar_diseno_constancia(text, text) to kiron_api, service_role;
