-- Espacio del nombre de los diseños de webinar (decisión del 15/12/2026).
-- Todos los diseños de constancia de webinar toman la configuración que el equipo eligió, la misma con la que arranca
-- un diseño nuevo (CAJA_NOMBRE_INICIAL en packages/shared/src/constancias.ts): centro al 50 % horizontal y 38 % vertical,
-- ancho del espacio 70 %, letra 63, negrita (700) y verde #8CC802.
-- Las constancias de webinar ya emitidas también se ven así: el diseño se dibuja al abrirlas. Los diseños de curso no
-- cambian. Idempotente.

update public.plantillas_constancia
   set nombre_x = 50,
       nombre_y = 38,
       nombre_ancho = 70,
       nombre_tam = 63,
       nombre_peso = 700,
       nombre_color = '#8cc802'
 where tipo = 'webinar';
