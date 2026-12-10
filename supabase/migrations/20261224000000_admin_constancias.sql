-- Constancias en el administrador (decisión del 10/12/2026): sección propia, separada en cursos y diplomados, y webinars.
-- Las constancias solo se emiten por las reglas (registro a un webinar concluido, curso aprobado); el administrador las
-- consulta y maneja los diseños: los sube, acomoda el nombre y los asigna. No emite ni revoca constancias a mano.
--   1. public.academia_cursos.plantilla_constancia: diseño de las constancias nuevas de ese curso (como en webinars).
--   2. kiron_api da de alta y edita diseños (public.plantillas_constancia). La imagen la sube la API a Storage.
--   3. public.admin_constancias: lista paginada de constancias emitidas con nombre y correo del titular. kiron_api no lee
--      auth.users, por eso es security definer y devuelve solo lo que la tabla del administrador muestra.
--   4. public.admin_asignar_diseno_constancia: asigna un diseño a cursos o webinars (uno por curso o webinar) y se lo da a
--      las constancias ya emitidas de esos cursos o webinars que no tenían diseño. Las que ya tenían uno lo conservan.
-- Solo kiron_api y service_role ejecutan las funciones; la API las llama detrás de requireSession("admin"). Idempotente.

-- 1. Diseño por curso -------------------------------------------------------------------------------------------------
alter table public.academia_cursos add column if not exists plantilla_constancia text
  check (plantilla_constancia ~ '^[a-z0-9_]{1,60}$');

-- 2. Alta y edición de diseños ----------------------------------------------------------------------------------------
grant insert, update on public.plantillas_constancia to kiron_api;
drop policy if exists kiron_api_alta on public.plantillas_constancia;
create policy kiron_api_alta on public.plantillas_constancia for insert to kiron_api with check (true);
drop policy if exists kiron_api_edicion on public.plantillas_constancia;
create policy kiron_api_edicion on public.plantillas_constancia for update to kiron_api using (true) with check (true);

-- 3. Constancias emitidas ---------------------------------------------------------------------------------------------
-- p_grupo: cursos (curso y diplomado) o webinars. p_buscar: folio exacto (también el de WordPress) o parte del nombre o
-- del correo. p_ref: slug del curso o webinar. total = filas que cumplen el filtro (para paginar).
create or replace function public.admin_constancias(
  p_marca text,
  p_grupo text,
  p_buscar text default null,
  p_ref text default null,
  p_limite integer default 50,
  p_desde integer default 0
)
returns table (
  folio text,
  tipo text,
  ref text,
  titulo text,
  fecha date,
  plantilla text,
  nombre text,
  correo text,
  total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with b as (select nullif(lower(btrim(coalesce(p_buscar, ''))), '') as q)
  select c.folio, c.tipo, c.ref, c.titulo, c.fecha, c.plantilla, p.nombre, a.email::text, count(*) over () as total
    from public.constancias c
   cross join b
    left join public.perfiles p on p.cuenta_id = c.cuenta_id and p.marca = coalesce(c.marca, p_marca)
    left join auth.users a on a.id = c.cuenta_id
   where (c.marca = p_marca or c.marca is null)
     and case p_grupo
           when 'webinars' then c.tipo = 'webinar'
           when 'cursos' then c.tipo in ('curso', 'diplomado')
           else false
         end
     and (p_ref is null or c.ref = p_ref)
     and (b.q is null
          or lower(c.folio) = b.q
          or lower(coalesce(c.folio_original, '')) = b.q
          or lower(coalesce(a.email::text, '')) like '%' || b.q || '%'
          or lower(coalesce(p.nombre, '')) like '%' || b.q || '%')
   order by c.fecha desc, c.folio desc
   limit least(greatest(coalesce(p_limite, 50), 1), 200)
  offset greatest(coalesce(p_desde, 0), 0);
$$;

-- 4. Asignación de diseños --------------------------------------------------------------------------------------------
-- p_refs: slugs que quedan con este diseño. Los que lo tenían y no vienen en la lista vuelven al diseño por defecto.
-- Devuelve cuántas constancias ya emitidas (sin diseño) tomaron este.
create or replace function public.admin_asignar_diseno_constancia(p_marca text, p_grupo text, p_clave text, p_refs text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tipo text;
  v_refs text[] := coalesce(p_refs, '{}');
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
    update public.webinars w set plantilla_constancia = null
     where w.marca = p_marca and w.plantilla_constancia = p_clave and not (w.slug = any (v_refs));
    update public.webinars w set plantilla_constancia = p_clave
     where w.marca = p_marca and w.slug = any (v_refs) and w.plantilla_constancia is distinct from p_clave;
  else
    update public.academia_cursos ac set plantilla_constancia = null
     where ac.marca = p_marca and ac.plantilla_constancia = p_clave and not (ac.slug = any (v_refs));
    update public.academia_cursos ac set plantilla_constancia = p_clave
     where ac.marca = p_marca and ac.slug = any (v_refs) and ac.plantilla_constancia is distinct from p_clave;
  end if;

  update public.constancias c set plantilla = p_clave
   where (c.marca = p_marca or c.marca is null)
     and c.ref = any (v_refs)
     and c.plantilla is null
     and case when p_grupo = 'webinars' then c.tipo = 'webinar' else c.tipo in ('curso', 'diplomado') end;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.admin_constancias(text, text, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_constancias(text, text, text, text, integer, integer) to kiron_api, service_role;
revoke all on function public.admin_asignar_diseno_constancia(text, text, text, text[]) from public, anon, authenticated;
grant execute on function public.admin_asignar_diseno_constancia(text, text, text, text[]) to kiron_api, service_role;
