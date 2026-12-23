# ADR-018: Vista medida de la grabación para el registro tardío

**Estado:** Aceptado
**Fecha:** 23/12/2026
**Decide:** Azul Clarito
**Depende de:** ADR-014 (constancia por webinar y curso)

## Contexto
Desde el 23/12/2026, un médico puede registrarse a un webinar ya concluido desde Webinars anteriores. Con la regla de "constancia a todo registrado", cualquiera podía juntar constancias de todos los webinars pasados sin ver ninguno. Se pidió medir si el médico ve el video antes de liberar su constancia, con el reproductor de YouTube incrustado y sin otra API de pago.

## Decisión
1. **Alcance.** La medición aplica solo al registro tardío (`webinar_registros.tardio`). Quien se registró antes de que terminara el webinar sigue con la regla del 08/12/2026: constancia desde el día siguiente a las 8:00 a.m.
2. **Requisito.** El médico debe ver al menos el 85 % de la grabación (`VISTA_MINIMA_WEBINAR`), contado en segundos distintos. La constancia sigue saliendo desde el día siguiente al webinar a las 8:00 a.m. y no suma puntos.
3. **Sin grabación no hay registro tardío.** La API responde 409, porque no habría nada que ver.
4. **Medición.** Se usa la YouTube IFrame Player API, que es gratuita y no pide clave. Cada segundo de reproducción se anota como un tramo; un salto (adelantar o regresar) no cuenta.
   - 1.5x o 2x no se permiten: el reproductor regresa a 1x y avisa.
   - El avance acumulado se manda a `POST /api/me/webinars/:slug/vista` cada 20 s, al pausar, al terminar y al salir de la pestaña.
5. **Control en el servidor.** `aplicarAviso` (en `packages/shared/src/webinar-vista.ts`) fusiona los tramos y limita lo nuevo al tiempo real transcurrido desde el aviso anterior: ×1.1 más 2 s, con un máximo de 120 s por aviso.
   - Un aviso que llega a menos de 10 s del anterior no se guarda. El siguiente lo reenvía, porque el reproductor manda lo acumulado.
   - La duración del video se fija con el primer aviso y no puede ser menor a un tercio de la duración programada.
6. **Emisión.** `public.emitir_constancias_webinar` exige el 85 % al registro tardío. La cifra 85 se repite en SQL; las pruebas con base de datos cubren esa emisión.

## Consecuencias
- La migración `20261231001300_webinar_vista_tardia.sql` se aplica antes de publicar la API. Sin ella:
  - El registro se guarda sin la marca de tardío.
  - La base emite la constancia como antes, sin exigir la vista.
  - No se guarda avance.
- El avance es dato personal (LFPDPPP): se borra con la cuenta (`on delete cascade`) y debe mencionarse en el aviso de privacidad.
- La página carga `https://www.youtube.com/iframe_api` solo cuando hay que medir. Si un bloqueador lo impide, se muestra el video normal y un aviso.
- La medición registra reproducción, no atención: no detecta si hay alguien frente a la pantalla.
- Usar la IFrame Player API implica aceptar los términos de servicio de las API de YouTube.
