-- Caducidad de banners (K-25, 21/12/2026). vence = primer día en que el banner ya no se muestra en el inicio (fecha de
-- México). La API la calcula al crear el banner: si es de un webinar, el día siguiente al webinar; si no, a los 6 meses.
-- null = no vence. El banner vencido se queda en el administrador (marcado como vencido) y ya no sale en el sitio.
-- Idempotente. A los banners que ya existían se les asigna la misma regla.
alter table public.banners add column if not exists vence date;

update public.banners b
   set vence = coalesce(
         (select ((w.inicio at time zone 'America/Mexico_City')::date + 1)
            from public.webinars w
           where w.marca = b.marca
             and (b.imagen = 'webinar:' || w.slug or b.enlace ~ ('/webinar/' || w.slug || '([/?#]|$)'))
           order by w.inicio desc
           limit 1),
         (b.creado_en at time zone 'America/Mexico_City')::date + interval '6 months'
       )::date
 where b.vence is null;
