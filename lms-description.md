# Arquitectura de Sistema LMS Propio (basado en uso real de Tutor LMS)

**Proyecto de referencia:** Vets Pharma / Pets Pharma — plataforma de cursos veterinarios con inscripción manual (sin cobro real a estudiantes).

---

## 1. Descripción funcional del sistema actual

### 1.1 Gestión de Cursos (Course Builder)

**Pestaña Basics:**
- Título del curso
- Descripción en formato HTML embebido con imágenes (temario, ponentes, información visual del curso — no se usa texto plano)
- Estado de publicación: público, programado o borrador
- Imagen destacada
- Precio configurado (regular y de oferta) **con fines exclusivamente visuales/psicológicos** — el curso se muestra con un precio aparente, pero los alumnos enrolados acceden sin cargo real. El modelo de "pricing" es cosmético, desacoplado del cobro real.

**Pestaña Curriculum:**
- Organización en Topics (temas) y Lessons (lecciones) anidadas
- Cada lección incluye:
  - Código embebido (iframe/script) de video hosteado en Bunny.net
  - Tiempo de reproducción del video (video playback time)
  - Archivos adjuntos de ejercicios/documentación de la clase (exercise files)
- Módulo de Quiz por tema, usando el conjunto completo de herramientas: tipos de pregunta (opción múltiple, verdadero/falso, respuesta abierta, etc.), configuración de calificación aprobatoria, límite de tiempo, intentos permitidos, orden aleatorio de preguntas, modo de retroalimentación, etc.

### 1.2 Listado y Administración de Cursos

- Vista tabular de todos los cursos con filtros por: estado (todos, míos, publicado, borrador, pendiente, programado, privado, papelera), categoría, fecha, búsqueda por texto
- Acciones en lote sobre múltiples cursos simultáneamente
- Metadatos visibles en la lista: cantidad de temas, lecciones, cuestionarios, tareas, autor, precio, fecha

### 1.3 Gestión de Estudiantes

- Listado global de estudiantes registrados en la plataforma, con: nombre, correo, fecha de registro, cantidad de cursos realizados
- Filtros por curso, fecha, orden y búsqueda

### 1.4 Enrollment (Inscripción) — Módulo crítico

- Inscripción manual de estudiantes seleccionados a cursos específicos (sin pasar por checkout/pago)
- Estados de inscripción: Approved / Cancelled
- Acciones en lote: aprobar o cancelar inscripciones masivamente
- Filtros por curso, fecha, estado, búsqueda
- Este es el mecanismo real de control de acceso — reemplaza al flujo de compra

### 1.5 Evaluaciones (Quiz)

- **Constructor de preguntas:** múltiples tipos de pregunta, opciones de respuesta, retroalimentación por respuesta, puntos por pregunta, aleatorización
- **Configuración (Settings):** límite de tiempo, calificación aprobatoria (%), número máximo de preguntas a responder, fecha de desbloqueo, layout de pregunta (una por pantalla o todas juntas), orden de preguntas, límite de caracteres para respuestas cortas/abiertas
- **Intentos del cuestionario:** panel donde se revisan todos los intentos de los alumnos por curso/cuestionario

### 1.6 Certificados

- Diseño de imagen base proporcionado por el equipo de diseño
- Inserción de variable dinámica (student_name) sobre la plantilla
- Edición mediante editor tipo Gutenberg
- Asociación certificado ↔ curso
- Liberación condicionada: el certificado solo se habilita cuando el alumno completa todas las lecciones (modo de finalización estricto)

### 1.7 Reportes

- Panel de estadísticas de desempeño: tasa de finalización, promedio de calificaciones, inscripciones por periodo, estudiantes activos/inactivos, certificados emitidos.

### 1.8 Configuración General (Ajustes)

Configuración **global** (aplica a todos los cursos por igual):
- Modo de finalización: Strict (estricto) o Flexible
- Modo de enfoque (spotlight/pantalla completa en lecciones)
- Resumen del contenido visible en la página del curso
- Acceso al contenido sin inscripción para admins
- Visibilidad: requiere sesión iniciada
- Expiración de inscripción

### 1.9 Addons activos (Tutor LMS actual)

Content Drip, Assignments, Reports, Email, Calendar, Quiz Export/Import, Enrollment, Certificate, Gradebook, Restrict Content Pro.

### 1.10 Roles del sistema

No existe rol de "Instructor" como entidad con permisos propios. Solo dos roles reales:
- **Admin:** crea/edita cursos, gestiona currículum, quizzes, inscribe/aprueba/cancela alumnos, crea certificados, configura ajustes globales, ve reportes.
- **Student:** consume contenido, presenta quizzes, descarga certificado al completar.

El campo "autor" de un curso es únicamente informativo/atribución (para mostrar "impartido por X"), sin lógica de permisos asociada.

---

## 2. Casos de uso

### UC-1: Admin crea un curso

**Actor:** Admin | **Precondición:** Admin autenticado

1. Admin accede al Course Builder
2. Completa **Basics**: título, descripción HTML, imagen destacada, categoría, dificultad, precio (cosmético), estado, visibilidad
3. Completa **Curriculum**: crea Topics → Lessons (video Bunny.net, playback time, adjuntos) y opcionalmente un Quiz por Topic
4. Guarda como borrador o publica

**Reglas:** El precio nunca dispara cobro real. Un curso puede publicarse sin `Enrollment` alguno.

**Postcondición:** `Course` creado con `Topic`/`Lesson`/`Quiz` asociados.

---

### UC-2: Admin configura un Quiz

**Actor:** Admin | **Precondición:** Existe un `Topic`

1. Admin abre el editor de Quiz desde el Topic
2. Agrega preguntas (tipo, opciones, respuesta correcta, explicación, puntos)
3. Configura Settings: tiempo límite, calificación aprobatoria, máximo de preguntas, orden aleatorio, layout, método de cálculo de nota final
4. Guarda el Quiz

**Postcondición:** `Quiz` con `QuizQuestion`/`QuizAnswerOption` listo para presentarse.

---

### UC-3: Admin inscribe (enrola) estudiantes a un curso

**Actor:** Admin | **Precondición:** Curso publicado; estudiantes ya registrados

1. Admin va a **Enrollment**
2. Filtra/busca estudiantes o cursos
3. Selecciona uno o varios (acción en lote)
4. Aplica **Aprobar** o **Cancelar**
5. Sistema crea/actualiza `Enrollment`

**Reglas:** Sin checkout ni pago. `approved` es lo único que da acceso. `inscrito_por` queda registrado como auditoría. Soporta lotes masivos (miles de registros).

**Postcondición:** `Enrollment.estado = approved` → curso visible/accesible para el estudiante.

---

### UC-4: Estudiante consume una lección

**Actor:** Student | **Precondición:** `Enrollment.estado = approved`

1. Estudiante entra al curso (si `modo_enfoque` global está activo, se oculta header/footer)
2. Selecciona Topic → Lesson
3. Reproduce el video embebido (Bunny.net)
4. Opcionalmente descarga archivos adjuntos
5. Sistema marca `LessonProgress.completada = true` **automáticamente** al alcanzar el % de reproducción configurado

**Regla confirmada:** El estudiante **no puede** marcar manualmente una lección como completada bajo ninguna circunstancia. Solo el sistema, vía evento del reproductor de video, dispara este cambio. No debe exponerse ningún endpoint que permita a un `student` modificar `LessonProgress` directamente. El umbral confirmado es **100% del video reproducido** — no hay margen de tolerancia.

**Postcondición:** `LessonProgress` actualizado; si era la última pendiente, se evalúa `CourseCompletion` (ver UC-6).

---

### UC-5: Estudiante presenta un Quiz

**Actor:** Student | **Precondición:** Enrollment aprobado; quiz desbloqueado

1. Estudiante inicia el quiz
2. Sistema aplica configuración (tiempo, orden, layout)
3. Estudiante responde dentro del límite de tiempo
4. Al finalizar o agotarse el tiempo, sistema califica automáticamente
5. Se crea `QuizAttempt` con sus `QuizAttemptAnswer`
6. Si `numero_intento` < límite permitido, puede reintentar
7. Nota final se calcula según método configurado (ej. nota más alta)

**Reglas:**
- `QuizAttempt.aprobado = true` si `calificacion_obtenida >= calificacion_aprobatoria` del quiz.
- El límite de intentos **no es global** — se configura por quiz individual (confirmado: hay exámenes con 1 intento y otros con 2). Igual que `calificacion_aprobatoria` y `limite_tiempo_segundos`, ya definidos por quiz.
- El estudiante, al terminar, solo ve su **calificación final** — nunca el detalle de qué preguntas acertó o falló, ni las respuestas correctas. Esto es equivalente al toggle "Hide Quiz Details from the Students" de Tutor LMS, y se maneja como configuración global (aplica a todos los quizzes por igual, sin excepción por curso).

**Postcondición:** `QuizAttempt` registrado; contribuye a `CourseCompletion`.

---

### UC-6: Sistema evalúa finalización de curso (proceso automático)

**Actor:** Sistema | **Se dispara:** al actualizarse `LessonProgress` o `QuizAttempt`

1. Sistema revisa `GlobalSettings.modo_finalizacion_default`
2. Si es **estricto**: verifica que TODAS las `Lesson` del curso tengan `LessonProgress.completada = true` para ese estudiante, Y todos los `Quiz` tengan al menos un `QuizAttempt.aprobado = true`
3. Si es **flexible**: el estudiante puede marcar el curso como completo manualmente
4. Si se cumplen las condiciones, se crea/actualiza `CourseCompletion`

**Postcondición:** `CourseCompletion` completo → dispara UC-7.

---

### UC-7: Sistema emite certificado

**Actor:** Sistema (automático) | **Precondición:** `CourseCompletion` existe; existe `CourseCertificate` asociado

1. Sistema detecta `CourseCompletion` nuevo
2. Busca `CourseCertificate` del curso
3. Genera `IssuedCertificate`: inserta `student_name`, genera código de verificación
4. Estudiante descarga el certificado desde su panel

**Postcondición:** `IssuedCertificate` disponible.

---

### UC-8: Admin diseña una plantilla de certificado

**Actor:** Admin | **Precondición:** Imagen base ya entregada por diseño

1. Admin sube la imagen base a `Certificate`
2. Usa editor tipo Gutenberg para posicionar `student_name` (y otras variables)
3. Guarda como Draft o Published
4. Asocia el certificado a uno o varios cursos (`CourseCertificate`)

**Postcondición:** `Certificate` listo para UC-7.

---

### UC-9: Admin revisa intentos de cuestionario

**Actor:** Admin

1. Accede al panel de "Intentos del cuestionario"
2. Filtra por curso, estudiante, fecha
3. Revisa calificación, respuestas, tiempo usado

**Postcondición:** Solo lectura — insumo para soporte/reportes.

---

### UC-10: Admin consulta reportes

**Actor:** Admin

Métricas cubiertas (confirmado: todas relevantes):
- Tasa de finalización por curso (`CourseCompletion` / `Enrollment` aprobados)
- Promedio de calificación por quiz (`QuizAttempt`)
- Inscripciones por periodo (`Enrollment.fecha_inscripcion`)
- Estudiantes activos vs. inactivos (última `LessonProgress`)
- Certificados emitidos por curso (`IssuedCertificate`)

No requieren tablas nuevas — son vistas/queries agregadas sobre el modelo ya definido.

---

### UC-11: Admin configura reglas globales de la plataforma

**Actor:** Admin

1. Admin accede a Ajustes → Curso
2. Configura (aplican a **todos** los cursos, confirmado como global): modo de finalización, modo enfoque, resumen de contenido, acceso admin sin inscripción, visibilidad, expiración de inscripción, % de video para auto-completar lección

**Postcondición:** `GlobalSettings` actualizado.

---

### Content Drip (uso limitado, confirmado)

Se usa ocasionalmente para desbloquear lecciones por fecha. No se modela como módulo complejo (sin desbloqueo por secuencia) — se cubre con un solo campo `fecha_desbloqueo` en `Lesson`.

---

## 3. Modelo de datos completo

### 3.1 User
```
User
- id
- nombre
- email
- password_hash
- role (admin | student)
- fecha_registro
```

### 3.2 GlobalSettings (singleton — una sola fila)
```
GlobalSettings
- id
- modo_finalizacion_default (flexible | estricto)
- modo_enfoque (boolean)
- mostrar_resumen_contenido (boolean)
- acceso_admin_sin_inscripcion (boolean)
- visibilidad_requiere_login (boolean)
- habilitar_expiracion_inscripcion (boolean)
- porcentaje_completado_leccion (int, % de video requerido para auto-completar — confirmado: 100)
- ocultar_detalle_intentos_estudiante (boolean, default true — el estudiante solo ve su calificación final, nunca el detalle de respuestas)
```

### 3.3 Category
```
Category
- id
- nombre
- slug
```

### 3.4 Course
```
Course
- id
- titulo
- slug / url
- descripcion_html
- estado (borrador | publicado | programado | privado | papelera)
- fecha_publicacion / fecha_programada
- imagen_destacada_url
- precio_regular (decimal) — cosmético
- precio_oferta (decimal) — cosmético
- es_gratis (boolean)
- nivel_dificultad
- categoria_id (FK → Category)
- autor_id (FK → User) — solo atribución/display, sin lógica de permisos
- fecha_creacion / fecha_actualizacion
```
> Nota: `modo_finalizacion`, `modo_enfoque`, `mostrar_resumen_contenido` y `visibilidad` se removieron de esta tabla — ahora viven en `GlobalSettings`.

### 3.5 Topic
```
Topic
- id
- course_id (FK)
- titulo
- orden
```

### 3.6 Lesson
```
Lesson
- id
- topic_id (FK)
- titulo
- video_embed_code (Bunny.net)
- video_playback_time
- fecha_desbloqueo (nullable — Content Drip; null = disponible de inmediato)
- orden
```

### 3.7 LessonAttachment
```
LessonAttachment
- id
- lesson_id (FK)
- archivo_url
- nombre_archivo
```

### 3.8 Quiz
```
Quiz
- id
- topic_id (FK)
- titulo
- limite_tiempo_segundos
- calificacion_aprobatoria (%)
- max_preguntas_a_responder
- fecha_desbloqueo
- layout_pregunta (una_por_pantalla | todas_juntas)
- orden_preguntas (fijo | aleatorio)
- limite_caracteres_respuesta_corta
- limite_caracteres_respuesta_abierta
- modo_retroalimentacion
- calculo_nota_final (mas_alta | promedio | primer_intento | ultimo_intento)
- intentos_permitidos (int, 0 = ilimitado — configurable por quiz, ej. algunos con 1, otros con 2)
```

### 3.9 QuizQuestion
```
QuizQuestion
- id
- quiz_id (FK)
- tipo (opcion_multiple | verdadero_falso | respuesta_abierta | llenar_espacios | respuesta_corta | emparejar | responder_imagen | ordenar)
- enunciado
- puntos
- respuesta_multiple_permitida (boolean)
- respuesta_requerida (boolean)
- orden_aleatorio_opciones (boolean)
- orden
```

### 3.10 QuizAnswerOption
```
QuizAnswerOption
- id
- question_id (FK)
- texto_opcion
- es_correcta (boolean)
- explicacion
```

### 3.11 Enrollment
```
Enrollment
- id
- user_id (FK → User, role=student)
- course_id (FK)
- estado (approved | cancelled | pending)
- fecha_inscripcion
- inscrito_por (FK → User, role=admin)
```

### 3.12 QuizAttempt
```
QuizAttempt
- id
- quiz_id (FK)
- user_id (FK)
- fecha_intento
- calificacion_obtenida
- aprobado (boolean)
- tiempo_usado_segundos
- numero_intento
```

### 3.13 QuizAttemptAnswer
```
QuizAttemptAnswer
- id
- attempt_id (FK)
- question_id (FK)
- respuesta_dada
- es_correcta (boolean)
```

### 3.14 LessonProgress
```
LessonProgress
- id
- user_id (FK)
- lesson_id (FK)
- completada (boolean) — solo el sistema puede modificarlo
- fecha_completado
```

### 3.15 CourseCompletion
```
CourseCompletion
- id
- user_id (FK)
- course_id (FK)
- fecha_completado
- porcentaje_avance
```

### 3.16 Certificate
```
Certificate
- id
- nombre
- imagen_base_url
- estado (draft | published)
- contenido_editor (HTML/bloques con variables)
```

### 3.17 CourseCertificate
```
CourseCertificate
- id
- course_id (FK)
- certificate_id (FK)
```

### 3.18 IssuedCertificate
```
IssuedCertificate
- id
- user_id (FK)
- course_id (FK)
- certificate_id (FK)
- fecha_emision
- codigo_verificacion
```

---

## 4. Diagrama de relaciones (resumen textual)

```
GlobalSettings (singleton, aplica a toda la plataforma)

User (role=admin)   1───N Course (autor_id, solo display)
User (role=admin)   1───N Enrollment (inscrito_por)

Category  1───N Course
Course    1───N Topic
Topic     1───N Lesson
Topic     1───1 Quiz (opcional)
Lesson    1───N LessonAttachment
Quiz      1───N QuizQuestion
QuizQuestion 1───N QuizAnswerOption

User (role=student) 1───N Enrollment ───N Course
User (role=student) 1───N QuizAttempt ───N Quiz
QuizAttempt 1───N QuizAttemptAnswer

User (role=student) 1───N LessonProgress ───N Lesson
User (role=student) 1───N CourseCompletion ───1 Course

Course    1───N CourseCertificate ───1 Certificate
User (role=student) 1───N IssuedCertificate
```

---

## 5. Reglas de negocio clave (resumen)

1. **Enrollment sin pago:** el precio de `Course` nunca se cruza con `Enrollment`. Son independientes — debe documentarse explícitamente en el código para evitar que se "corrija" como si fuera un bug.
2. **Completitud estricta → certificado:** `CourseCompletion` solo se marca completo si TODAS las `Lesson` tienen `LessonProgress.completada = true` Y todos los `Quiz` tienen al menos un `QuizAttempt.aprobado = true` (cuando `GlobalSettings.modo_finalizacion_default = estricto`).
3. **Progreso de lección 100% automático:** ningún endpoint debe permitir que un `student` marque manualmente una lección como completada. Solo el evento del reproductor de video, al alcanzar el 100% de reproducción, puede disparar esta actualización.
4. **Acciones en lote:** tanto `Enrollment` como el listado de `Course` deben soportar operaciones bulk (aprobar/cancelar N inscripciones, cambiar estado de N cursos) — uso confirmado a escala de miles de registros.
5. **Reintentos de quiz:** controlados por `numero_intento` + `calculo_nota_final`, y el tope de intentos (`intentos_permitidos`) se define **por quiz**, no de forma global — cada examen puede tener su propia política (1, 2, o más intentos).
6. **Calificación visible, detalle oculto:** el estudiante siempre ve su nota final de un quiz, pero nunca el desglose de respuestas correctas/incorrectas — eso es exclusivo del panel de Admin.
6. **Configuración global, no por curso:** todos los toggles de comportamiento (modo de finalización, modo enfoque, etc.) viven en `GlobalSettings`, no en `Course`.
7. **Sin rol de instructor:** toda la gestión la realiza el rol `admin`; el campo `autor_id` en `Course` es puramente informativo.
8. **Content Drip mínimo:** solo se necesita `fecha_desbloqueo` en `Lesson` — no se requiere lógica de desbloqueo secuencial.

---

## 6. Decisiones cerradas (antes eran pendientes)

- [x] **`porcentaje_completado_leccion` = 100%.** No hay margen de tolerancia — el video debe reproducirse completo para que `LessonProgress.completada` cambie a `true`.
- [x] **Pestaña "Additional" del Course Builder no se usa.** No aporta campos al modelo — se descarta oficialmente, no se modela.
- [x] **Detalle de intentos de quiz oculto para el estudiante.** Solo ve su calificación final. El detalle completo de respuestas (correctas/incorrectas) queda reservado exclusivamente al Admin, vía `GlobalSettings.ocultar_detalle_intentos_estudiante = true` por defecto.
- [x] **Límite de intentos de quiz: configurable por quiz, no global.** Se agregó `Quiz.intentos_permitidos` al modelo — cada quiz define su propio número de intentos (ej. 1 para un examen final, 2 para una evaluación de práctica), igual que ya ocurría con `calificacion_aprobatoria` y `limite_tiempo_segundos`.

No quedan pendientes abiertos del análisis funcional. El modelo de datos y los casos de uso están listos para pasar a la definición del stack técnico.
