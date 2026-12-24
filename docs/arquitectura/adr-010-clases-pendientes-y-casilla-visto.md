# ADR-010: Clases pendientes de grabación, casilla "Visto" y cursos del catálogo editables

**Estado:** Aceptado
**Fecha:** 09/12/2026
**Decide:** Azul Clarito con la retroalimentación de Kirón del 09/12/2026

## Contexto
Kirón imparte las clases en vivo y entrega cada grabación después de la sesión, una por una y en orden. Con la versión anterior:
- Un curso no se podía publicar mientras una lección no tuviera video (`editorIssues`).
- Una lección sin video se le mostraba al alumno como una lección normal.
- Los cursos del catálogo (`data/real/cursos.json`) no se podían editar: no tenían temario real ni botón "Editar".
- La lección solo se completaba al llegar el video al 100 %. Kirón pidió que, por ahora, el alumno pueda marcarla con una casilla.

## Decisión
1. **Clase pendiente de grabación.** Una lección del editor sin video de Bunny es `pendiente` (`lessonIsPending` en `packages/shared/src/lms.ts`).
   - No impide publicar. La lección con video sí necesita su duración.
   - El alumno la ve como "Grabación disponible próximamente". No tiene reproductor ni casilla, y la API responde 409 (`pendiente: true`) a `avance` y `visto`.
   - La siguiente lección sugerida salta las pendientes.
2. **Examen final solo con todo completo.** El examen se abre cuando todas las lecciones están completas (regla vigente de `lessonsDone`). Si faltan grabaciones, el motivo lo dice.
3. **Casilla "Visto" (medida temporal).** `POST /api/me/cursos/:slug/lecciones/:i/visto` marca la lección como completada.
   - Suma los mismos puntos que completar el video y puede emitir la constancia.
   - Solo marca, no desmarca: así una constancia emitida nunca queda sin sustento.
   - Respeta la inscripción, el desbloqueo por fecha y las clases pendientes.
   - El reporte de avance del video al 100 % sigue funcionando igual.
4. **Cursos del catálogo editables.** `POST /api/admin/editor/desde-catalogo/:slug` pasa el curso al editor una sola vez y conserva:
   - el slug;
   - el estado y la fecha programada;
   - el precio informativo, la portada, la calificación pública y el color de la tarjeta;
   - el desbloqueo por fecha;
   - el número, orden y agrupación de las lecciones, por lo que el avance por índice sigue siendo válido;
   - el examen de ejemplo con sus reglas y en el mismo orden, por lo que los intentos siguen siendo válidos.

   Las lecciones quedan pendientes hasta que se pegue cada video. Inscripciones, constancias y plantillas siguen ligadas por slug. En la lista de cursos, "Editar" hace la conversión y abre el editor.
5. **Curso sin lecciones.** Se acepta como curso de solo examen final (ADR-005), también en el editor.

## Consecuencias
- Cambia una regla de ADR-005: "no hay marcado manual" ya no aplica. Se actualizaron los textos del alumno, del editor y de Ajustes, y la pregunta del examen de ejemplo que lo afirmaba.
- La casilla permite completar el curso sin ver los videos. Es una decisión de negocio de Kirón y se revisa al integrar el reproductor real de Bunny (plan de mejoras del LMS, fase E).
- Las clases llegan en orden, así que agregarlas al final del temario basta. La restricción de índices posicionales del editor (no mover ni borrar lecciones con avance) se mantiene.
- Al convertir un curso del catálogo, los alumnos con avance ven las lecciones restantes como pendientes hasta que se carguen los videos reales. Es lo correcto: el demo no tiene esos videos.
- Un curso convertido aparece después de los cursos nuevos del editor en los listados. No vuelve al catálogo.
- Tests: `apps/api/tests/clases-pendientes.test.ts`, `packages/shared/src/lms.v25.test.ts`, `apps/web/src/features/academia/academia.test.tsx` y `apps/web/src/features/admin/admin.test.tsx`.

## Cuándo revisar esta decisión
- Al integrar el reproductor real de Bunny: decidir si la casilla "Visto" se retira.
- Si las clases dejan de llegar en orden: pasar el avance a IDs estables de lección (plan de mejoras, fase B).

## Actualización 24/12/2026
- **La casilla es configurable.** En Ajustes de la academia, `marcarVisto` muestra u oculta la casilla "Lección completa" para todos los cursos (`AcademySettings.marcarVisto`). La vista del alumno recibe ese ajuste en `CourseDetail.ajustes`.
- **Prueba en rojo.** `apps/api/tests/cursos-inscripciones.test.ts` ("hallazgo 4") espera que `ajustes` traiga solo `enfoque`, pero ya trae también `marcarVisto`. Hay que decidir con Migue si se actualiza la prueba. El alumno necesita ese dato para que se le muestre la casilla.
- Los webinars miden la grabación aparte, solo para el registro tardío (ADR-018). La casilla no aplica ahí.
