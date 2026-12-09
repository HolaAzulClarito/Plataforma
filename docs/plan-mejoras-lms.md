# Plan de implementación: mejoras del LMS (academia)

**Fecha:** 09/12/2026 (versión 2, ajustada con la retroalimentación de Kirón del mismo día)
**Base:** `main` en `914a022` (merge del PR #44)
**Rama:** `feat/editar-cursos-academia`
**Insumo:** `lms-description.md` y la retroalimentación de Kirón del 09/12/2026
**Estado:** Propuesto. Las decisiones de la sección 3 las toman personas antes de cerrar el alcance.

> Nota de privacidad: `lms-description.md` toma como referencia el proyecto de otro cliente. Solo se usa su análisis funcional; ningún nombre, dato ni contenido de ese cliente entra al repositorio de Kirón.

---

## 0. Estado al 09/12/2026 (segunda respuesta de Kirón)

Decidido por Kirón:
- Las clases sin video se muestran como "Grabación disponible próximamente".
- Las grabaciones llegan **en orden**, así que agregarlas al final del temario basta. La Fase B (IDs estables) queda en espera.
- Los cursos del catálogo **sí** se tienen que poder editar.
- Por ahora el alumno puede marcar la lección con una casilla "Visto". Esto reemplaza, de momento, el "solo 100 % automático".
- El examen final se abre hasta que todo esté completo (respuesta a D1).

Implementado en `feat/editar-cursos-academia` (ADR-010): Fase A, casilla "Visto" y Fase C en su versión mínima. La Fase C quedó así: los cursos del catálogo se pasan al editor al dar "Editar", con sus clases pendientes. Pendientes: D2 (ocultar pestañas), Fase D y Fase E.

---

## 1. Lo que pidió Kirón

1. **Alcance real de uso.** Solo se usan cinco piezas: creador de cursos, estudiantes, intentos del cuestionario, inscripciones (enrollment) y el creador de constancias (certificate builder) para asignar la constancia a cada curso.
2. **Editar cursos después de creados.** Las clases se graban en vivo y los videos llegan después, uno por uno. El curso tiene que poder crearse, publicarse y completarse conforme llegan las grabaciones.

---

## 2. Cómo está hoy en `main`

### 2.1 Mapa de las pestañas de la academia contra el alcance de Kirón

| Pestaña (`ACADEMIA_TABS`) | ¿La usa Kirón? | Propuesta |
|---|---|---|
| Cursos (y el editor) | Sí | Ajustar (sección 4) |
| Inscripciones | Sí | Se queda igual |
| Alumnos y grupos | Sí | Se queda igual |
| Intentos | Sí | Se queda igual |
| Constancias (plantillas) | Sí | Se queda igual; revisar la asignación de plantilla a curso |
| Calificaciones | No | Ocultar del menú |
| Exámenes | No | Ocultar del menú (la configuración del examen ya vive dentro del editor del curso) |
| Automatizaciones | No | Ocultar del menú |
| Reportes | No | Ocultar del menú |
| Ajustes | No lo mencionaron | Ocultar del menú; los valores actuales se quedan como fijos (D2) |

"Ocultar" = se quita del menú y de las rutas de la administración, sin borrar código ni endpoints. Si Kirón las pide después, se reactivan sin desarrollo nuevo.

### 2.2 Edición de cursos: qué funciona y qué no

**Funciona:**
- Los cursos creados en el editor ya se pueden editar en cualquier estado, incluso publicados: datos básicos, módulos, lecciones, video de Bunny, duración, adjuntos, desbloqueo por fecha y examen.
- Pegar el video de Bunny a una lección existente se permite aunque el curso tenga alumnos con avance.
- La API protege el avance de los alumnos: con avance, no deja borrar ni mover lecciones existentes, solo agregar al final.

**No funciona para el flujo de Kirón:**

| # | Problema | Dónde | Efecto |
|---|---|---|---|
| P1 | Los 141 cursos del catálogo real (`data/real/cursos.json`) **no se pueden editar**. En la lista solo tienen "Ver" y "Examen"; el botón "Editar" aparece solo en cursos creados en el editor (`Cursos.tsx`, `r.nuevo`) | `apps/web/src/features/admin/academia/Cursos.tsx`, `apps/api/src/modules/cursos/service.ts` | Kirón no puede agregar clases a los cursos que ya existen |
| P2 | **No se puede publicar un curso con clases sin video.** `editorIssues` bloquea la publicación si cualquier lección no tiene video o duración | `packages/shared/src/lms.ts` (`editorIssues`), `editor/service.ts` (`publishEditorCourse`, `updateEditorCourse`) | El curso tendría que quedarse en borrador hasta tener todas las grabaciones, cuando Kirón quiere abrirlo e ir agregando |
| P3 | **No existe el estado "clase pendiente de grabación".** Una lección sin video, en un curso publicado, se le muestra al alumno como lección normal con reproductor vacío | `cursos/service.ts` (`lessonInfo`), `academia/Curso.tsx` | Mala experiencia y riesgo de que el alumno vea un reproductor roto |
| P4 | **El avance se guarda por posición de la lección** (`done: number[]`). Por eso, con alumnos dentro, solo se puede agregar al final del último módulo con lecciones | `progreso/service.ts`, `editor/service.ts` (`assertAppendOnly`) | Si Kirón arma el temario por módulos y llega una clase de un módulo anterior, la API la rechaza |
| P5 | Lecciones del catálogo con títulos y duraciones inventadas (`lessonDuration`, `Lección 01`) | `cursos/service.ts`, `lms.ts` | Al migrar los cursos al editor hay que capturar el temario real |
| P6 | Riesgo de seguridad del plan anterior: `POST /me/cursos/:slug/lecciones/:i/avance` acepta `{"pct":100}` del navegador | `progreso/routes.ts` | Un alumno puede completar lecciones sin ver el video. Sigue vigente |

---

## 3. Decisiones que toman personas

| # | Decisión | Recomendación | Decide |
|---|---|---|---|
| D1 | ¿Cuándo se abre el examen final si el curso todavía tiene clases pendientes de grabación? | El examen se abre hasta que **todas** las clases tengan video y el alumno las complete. La constancia sigue exigiendo todas las lecciones y el examen aprobado (ADR-005) | Account Lead Kirón |
| D2 | Pestañas que no se usan: ¿ocultar o eliminar? | Ocultar (sección 2.1). Ajustes se queda con los valores actuales | Account Lead Kirón |
| D3 | Cursos del catálogo: ¿se migran todos al editor o solo los que siguen vivos? | Migrar todos con su temario actual como base editable; los que ya no se imparten quedan en borrador o privado | Kirón |
| D4 | ¿Se avisa al alumno cuando se sube una clase nueva? | Fuera de esta iteración (Automatizaciones está fuera del alcance). Se anota como mejora | Kirón |
| D5 | Cerrar ADR-006 (aprobación por nota final), hoy en estado Propuesto | Aceptar la opción B, ya implementada | Account Lead Kirón |

---

## 4. Fases de implementación

Criterio de salida común: `npm run typecheck`, `npm run lint` y `npm test` en verde; textos vía i18n (ES/EN); reglas nuevas en `packages/shared/src/lms.ts` con tests; legacy sin tocar.

### Fase A — Clases pendientes de grabación (resuelve P2 y P3) · prioridad 1
Es el corazón del pedido: crear el curso con su calendario de clases y pegar cada video cuando llegue.

1. **Regla compartida.** En `lms.ts`, una lección sin video es `pendiente`. Nuevo `lessonIsPending(l)`. `editorIssues` deja de bloquear la publicación por lecciones sin video; solo exige que **las lecciones con video** tengan duración, que el curso tenga al menos una lección y que el examen tenga preguntas.
2. **Fecha estimada opcional.** Campo `fechaClase` (ISO) por lección para mostrar "Disponible a partir del DD/MM/AAAA". Se puede reutilizar `desbloqueo` si D1 no pide distinguirlos.
3. **Vista del alumno** (`Curso.tsx`): la clase pendiente se muestra con candado y el texto "Grabación disponible próximamente" (o la fecha); no abre reproductor ni reporta avance.
4. **API:** `reportLesson` responde 409 en lecciones pendientes. `lessonsDone` y `nextLesson` cuentan solo para el cierre: el examen se abre cuando no hay pendientes y todas están completas (D1).
5. **Editor:** indicador en el temario ("3 de 8 clases con video"), filtro rápido de "pendientes" y botón "Pegar video" directo en la fila de la lección.
6. **Constancia:** si un alumno ya tenía todo completo y se agrega una clase nueva, la constancia ya emitida no se revoca (consistente con ADR-006).
7. **Tests:** publicar con pendientes, alumno no puede avanzar en pendiente, examen bloqueado mientras haya pendientes, constancia sale al completar la última clase recién subida.

### Fase B — Avance por ID estable de lección (resuelve P4) · prioridad 1
Rama hija o mismo PR que Fase A, según tamaño.

1. Cada `EditorLesson` recibe un `id` estable (uuid corto) al crearse.
2. El avance pasa de `done: number[]` a `done: string[]` (IDs) y `visto` a `Record<id, pct>`; migración de los registros semilla existentes.
3. Se eliminan `assertAppendOnly` y las restricciones de mover lecciones: agregar, mover o renombrar ya no altera el avance de nadie. Borrar una lección con avance sigue pidiendo confirmación explícita.
4. Las rutas del alumno siguen aceptando índice en la URL por compatibilidad, pero el servidor resuelve al ID.

### Fase C — Los cursos del catálogo se pueden editar (resuelve P1 y P5) · prioridad 1
1. Script de migración que convierte cada curso de `data/real/cursos.json` en `EditorCourse`: datos básicos, precio informativo, portada, un módulo con sus lecciones actuales marcadas como **pendientes** (sin video inventado) y el examen de ejemplo como base.
2. `allCourses` deja de mezclar orígenes: todo curso es de editor. Se retiran `lessonDuration` y los títulos genéricos.
3. En la lista de cursos, todos los cursos muestran "Editar", "Ver" y estado; desaparece la columna de examen separada.
4. Slugs y folios de constancias existentes se conservan (las URLs públicas y la verificación no cambian).
5. Se preserva el caso de curso "solo examen final" (ADR-005).
6. [FALTA DATO] Temario real, videos de Bunny y duraciones de los cursos que sigan vivos (D3). Mientras falten, quedan como clases pendientes, que con Fase A ya es un estado válido.

### Fase D — Administración enfocada en lo que se usa (resuelve 2.1) · prioridad 2
1. `ACADEMIA_TABS` se reduce a: Cursos, Inscripciones, Alumnos y grupos, Intentos, Constancias.
2. Las rutas ocultas redirigen a Cursos; los endpoints se mantienen.
3. En Constancias, revisar que asignar plantilla a curso funcione también con los cursos migrados en Fase C.
4. Actualizar tests de navegación de la administración y `docs/mapa-rutas.md`.

### Fase E — Progreso validado en el servidor (resuelve P6) · prioridad 2
Sin cambios contra la versión 1 del plan: sesión de reproducción emitida por el servidor, latidos con el tiempo del video, el servidor decide el 100 %, reproductor real de Bunny con eventos. ADR-010.

### Fuera de este alcance (se reabre si Kirón lo pide)
- Quiz por tema, modo de finalización flexible, tipos de pregunta adicionales y ponderación por puntos (versión 1 del plan, sección 2 y Fase 2).
- Reportes y automatizaciones.
- Persistencia en Supabase de la academia (ADR-007): sigue siendo requisito para producción, pero va en su propio proyecto después de cerrar el modelo de Fases A a C.

---

## 5. Orden

```
Fase A (clases pendientes) ─┐
Fase B (IDs estables)  ─────┼─→ Fase C (catálogo editable) ─→ Fase D (menú enfocado)
                             │
Fase E (progreso seguro) ────┘  (independiente; puede ir en paralelo)
```

A y B primero porque C migra los cursos ya con el modelo final. D es la más chica y puede adelantarse si Kirón quiere ver el menú limpio pronto.

## 6. Pendientes

- [FALTA DATO] Respuesta a D1–D5.
- [FALTA DATO] Lista de cursos del catálogo que siguen vivos y su temario real (D3).
- [FALTA DATO] Si las constancias de la academia tendrán valor curricular con DC-3.
