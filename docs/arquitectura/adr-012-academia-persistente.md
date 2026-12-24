# ADR-012: Academia persistente en Supabase

**Estado:** Aceptado
**Fecha:** 10/12/2026
**Decide:** Azul Clarito

## Contexto
Con sesión real, las cuentas, los webinars, las constancias y el catálogo de cursos ya estaban en Supabase. La academia no: las inscripciones, el avance de lecciones, los intentos de examen, las solicitudes de intento adicional y los puntos del Club MVZ vivían solo en la memoria de la API (ADR-003).

La API de pruebas corre en el plan gratuito de Render, que duerme el servidor tras unos 15 minutos sin uso y lo reinicia en cada despliegue. Cada reinicio borraba todo eso: un médico se inscribía, el curso aparecía en "Mis cursos" y desaparecía después.

Reescribir los seis módulos de la academia (unos 20 puntos del código) para que consulten la base directamente es el destino, pero es un cambio grande y con riesgo para reglas ya probadas (ADR-005, ADR-006, ADR-010).

## Decisión
1. **Fuente de verdad en la base.** `public.academia_registros` guarda un registro por (marca, colección, clave), con el dato en jsonb. Colecciones: inscripciones, avance, intentos, solicitudes, intentos adicionales autorizados, puntos, movimientos y canjes.
2. **La memoria es el área de trabajo.** Los módulos siguen igual:
   - La primera petición carga los registros de la marca en memoria, una vez por proceso.
   - Después de cada petición se compara la memoria con lo último guardado y se escribe solo lo que cambió: altas, cambios y bajas. Ningún camino de escritura se queda sin guardar.
   - Si una escritura no se pudo guardar, la petición responde 503 y lo pendiente se vuelve a intentar en la siguiente.
   - Solo se guardan cuentas reales (id de cuenta). Los datos de ejemplo nunca se guardan.
3. **Constancia de curso en la base.** Al aprobar un curso, `public.emitir_constancia_curso` emite la constancia en `public.constancias`:
   - con el folio de la misma secuencia que las de webinar;
   - con el diseño asignado al curso (`academia_cursos.plantilla_constancia`);
   - una sola por cuenta y curso (índice único).
   Aparece en "Mis certificados" y se verifica como las demás.
4. **Borrado.** Al borrar la cuenta, sus registros se borran en cascada: son datos de la persona (avance, respuestas, puntos). La constancia se conserva sin titular (H-024). Al borrar solo el perfil de una marca, se borra la academia de esa marca.

## Consecuencias
- Las inscripciones, el avance, los intentos y los puntos sobreviven a reinicios y despliegues.
- **Supone una sola instancia de la API.** Con dos instancias, cada una tendría su propia memoria y no vería los cambios de la otra hasta reiniciar. Antes de escalar a más de una instancia, los módulos deben consultar la base directamente.
- ~~Los listados del administrador de la academia (inscripciones, alumnos, calificaciones) siguen pensados para el demo: con cuentas reales muestran el id de la cuenta en vez del nombre. Es un cambio aparte.~~ Resuelto el 17/12/2026 (abajo).
- El avance de cursos de WordPress de las cuentas migradas todavía no se sube. Ahora que hay dónde guardarlo, es el siguiente paso. (24/12/2026: los intentos de examen migrados ya están en `academia_registros`, con su desglose de respuestas solo para la administración, PR #145. Las inscripciones y el avance de lecciones siguen pendientes.)

## Actualización 17/12/2026: alumnos reales en la administración
- Con cuentas reales, los alumnos de ejemplo se quitan de la memoria al cargar la academia: no salen en la administración ni en los reportes.
- `u` sigue siendo el id de la cuenta. Nombre y correo se resuelven con `public.admin_personas` (`modules/academia/personas.ts`). Sin nombre en el perfil se muestra el correo; el id nunca se muestra.
- La migración `20261231000700_admin_personas.sql` se aplica antes de publicar la API que la usa.

## Actualización 24/12/2026: puntos del Club MVZ
- Los puntos, los movimientos y los canjes se guardan en `academia_registros` con el mismo mecanismo.
- Completar bien el registro (nombre y teléfono) suma puntos una sola vez por cuenta (K-38, regla `registro`). El valor de 100 puntos es provisional: [FALTA DATO] confirmación de Kirón.
- **Sigue en memoria:** los valores de las reglas y el catálogo de premios que edita la administración (se cargan de `apps/api/src/data/ejemplo/reglas.json` y `premios.json` al arrancar). Un reinicio de la API los regresa a los de la carga inicial. Falta guardarlos en la base.
- El registro tardío a un webinar no suma puntos (ADR-018).
