-- K-13: fecha de baja/cierre global por curso (ISO AAAA-MM-DD; vacío = sin fecha de cierre).
-- Al llegar esta fecha todos los alumnos pierden acceso al curso sin importar cuándo se inscribieron.
alter table public.academia_cursos
  add column if not exists fecha_baja text not null default '';
