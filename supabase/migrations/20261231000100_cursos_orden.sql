-- Orden manual de cursos en Academia y en el administrador.
alter table public.academia_cursos
  add column if not exists orden integer not null default 0;

with numerados as (
  select id, row_number() over (partition by marca order by creado_en asc, id asc) - 1 as pos
  from public.academia_cursos
)
update public.academia_cursos c
set orden = n.pos
from numerados n
where c.id = n.id;

create index if not exists academia_cursos_marca_orden_idx on public.academia_cursos (marca, orden);
