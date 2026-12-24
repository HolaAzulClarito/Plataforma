/* Textos nuevos de academia, panel del médico y webinars (versión React con API). Ganan sobre en.ts y extra.ts.
   Diccionario exacto y reglas con expresión regular (texto en español -> inglés). */
/* Motivos de "sin_intentos" por la regla de nota final (ADR-006); los arma la API con la etiqueta de la regla. */
function gradeRuleReasons(): Record<string, string> {
  const rules: [string, string][] = [
    ["Calificación más alta", "Highest grade"],
    ["Promedio de los intentos", "Average of attempts"],
    ["Primer intento", "First attempt"],
    ["Último intento", "Last attempt"],
  ];
  return Object.fromEntries(
    rules.flatMap(([es, en]) => [
      [`Con la regla "${es}", tu calificación final ya no puede llegar a la aprobatoria.`, `With the "${en}" rule, your final grade can no longer reach the passing grade.`],
      [
        `Con la regla "${es}", los intentos que te quedan no alcanzan la aprobatoria. La administración puede autorizar un intento adicional.`,
        `With the "${en}" rule, your remaining attempts can't reach the passing grade. The admin team can approve an extra attempt.`,
      ],
    ]),
  );
}

export const I18N_EXTRA_ACADEMIA: Readonly<Record<string, string>> = {
  // Academia y landing del curso
  "Secciones de la academia": "Academy sections",
  "Inscripción confirmada": "Enrollment confirmed",
  "Inscribirme de nuevo": "Enroll again",
  "El temario completo se muestra al iniciar sesión o al inscribirte.": "The full syllabus is shown when you sign in or enroll.",
  "Todavía no hay calificaciones": "No ratings yet",
  "Este curso no está disponible": "This course is not available",
  "No pudimos inscribirte": "We couldn't enroll you",

  // Vista del curso y examen final
  "completada": "completed",
  "Avance del video": "Video progress",
  "Continuar examen final": "Continue final exam",
  "Terminaste las lecciones, pero sin aprobar el examen no se emite el certificado. Para presentar otra vez, la administración tiene que autorizar un intento adicional.":
    "You finished the lessons, but no certificate is issued without passing the exam. To take it again, the admin team has to approve an extra attempt.",
  "Tu solicitud anterior fue rechazada. Puedes enviar otra.": "Your previous request was declined. You can send another one.",
  "El intento cuenta desde que lo inicias.": "The attempt counts from the moment you start it.",
  "Si se acaba el tiempo, tus respuestas se envían solas.": "If time runs out, your answers are submitted automatically.",
  "El certificado se emite al terminar todas las lecciones y aprobar el examen final.": "The certificate is issued when you finish all lessons and pass the final exam.",
  "Iniciar examen": "Start exam",
  "Se acabó el tiempo. Enviamos tus respuestas.": "Time is up. We submitted your answers.",
  "Tiempo restante": "Time left",
  "Correcta:": "Correct:",
  "No pudimos guardar tu avance": "We couldn't save your progress",
  "No pudimos enviar la solicitud": "We couldn't send the request",
  "No pudimos iniciar el examen": "We couldn't start the exam",
  "No pudimos enviar tus respuestas": "We couldn't submit your answers",
  "No pudimos abrir el certificado": "We couldn't open the certificate",
  "Tu calificación final ya quedó definida": "Your final grade is already settled",
  "Sin aprobar el examen final no se emite el certificado.": "No certificate is issued without passing the final exam.",
  "El examen final todavía no tiene preguntas": "The final exam has no questions yet",
  "Vista de administrador: el examen final se revisa desde el editor del curso": "Admin view: the final exam is reviewed from the course editor",
  ...gradeRuleReasons(),

  // Verificación
  "Verificando…": "Verifying…",
  "emitida el": "issued on",
  "a nombre de": "to",
  "Titular anonimizado": "Holder anonymized",
  "No pudimos verificar el folio en este momento.": "We couldn't verify the number right now.",

  // Panel del médico
  "Club": "Club",
  "(México)": "(Mexico)",
  "Ver la página del webinar": "See the webinar page",
  "No tienes cursos en curso.": "You have no courses in progress.",
  "Explora la academia": "Explore the academy",
  "Enviada el": "Sent on",
  "Todavía no tienes cursos.": "You don't have any courses yet.",
  "Ves la calificación final del examen de cada curso. El certificado se emite solo con todas las lecciones terminadas y el examen final aprobado.":
    "You see the final exam grade for each course. The certificate is issued only when all lessons are finished and the final exam is passed.",
  "Todavía no tienes certificados.": "You don't have any certificates yet.",
  "No pudimos hacer el canje": "We couldn't complete the redemption",

  // Webinars
  "Vista del equipo Kirón": "Kirón team view",
  "El registro, la sala en vivo y la asistencia son para médicos. Inicia sesión como médico para probarlos.":
    "Registration, the live room and attendance are for vets. Sign in as a vet to try them.",
  "Hrs (centro de México)": "Hrs (central Mexico time)",
  "No pudimos registrar tu asistencia": "We couldn't log your attendance",
  "No pudimos registrarte al webinar": "We couldn't register you for the webinar",

  // Clases pendientes de grabación y casilla "Lección completa" (ADR-010)
  "Grabación disponible próximamente": "Recording available soon",
  "Visto": "Watched",
  "Lección completa": "Lesson complete",
  "Lección marcada como vista": "Lesson marked as watched",
  "Lección marcada como completada": "Lesson marked as completed",
  "Siguiente lección": "Next lesson",
  "Ir al examen final": "Go to final exam",
  "Terminaste el curso. Tu certificado ya está en tu panel.": "You finished the course. Your certificate is in your dashboard.",
  "Terminaste todas las lecciones. Ya puedes presentar el examen final.": "You finished all the lessons. You can now take the final exam.",
  "Puedes ver las lecciones en el orden que quieras. Cada una se marca como completada cuando el video llega al 100 % o cuando marcas la casilla «Lección completa». Las clases que todavía no tienen grabación aparecen como «Grabación disponible próximamente». Al terminar todas las lecciones se abre el examen final, y el certificado se emite solo si lo apruebas.":
    "You can watch the lessons in any order. Each one is marked as completed when the video reaches 100% or when you tick the “Lesson complete” box. Classes that don't have a recording yet show as “Recording available soon”. When you finish all the lessons the final exam opens, and the certificate is issued only if you pass it.",
  "Puedes ver las lecciones en el orden que quieras. Cada una se marca como completada automáticamente cuando ves el video al 100 %. Las clases que todavía no tienen grabación aparecen como «Grabación disponible próximamente». Al terminar todas las lecciones se abre el examen final, y el certificado se emite solo si lo apruebas.":
    "You can watch the lessons in any order. Each one is marked as completed automatically when you watch 100% of the video. Classes that don't have a recording yet show as “Recording available soon”. When you finish all the lessons the final exam opens, and the certificate is issued only if you pass it.",
  "Marcar lección como completada está desactivado en Ajustes": "Marking lessons as completed is disabled in Settings",
  "Puedes ver las lecciones en el orden que quieras. Cada una se marca como completada cuando el video llega al 100 % o cuando marcas la casilla «Visto». Las clases que todavía no tienen grabación aparecen como «Grabación disponible próximamente». Al terminar todas las lecciones se abre el examen final, y el certificado se emite solo si lo apruebas.":
    "You can watch the lessons in any order. Each one is marked as completed when the video reaches 100% or when you tick the “Watched” box. Classes that don't have a recording yet show as “Recording available soon”. When you finish all the lessons the final exam opens, and the certificate is issued only if you pass it.",
  "El examen final se abre cuando estén todas las grabaciones y termines todas las lecciones":
    "The final exam opens once all recordings are available and you finish every lesson",
  // Vigencia de cursos (K-13)
  "Disponible hasta": "Available until",
  "Este curso ya cerró": "This course has already closed",
  // Inscripción automática por listado (K-09)
  "El acceso a este curso lo asigna el equipo de Academia Kirón. Cuando te registren recibirás tus accesos por correo.":
    "Access to this course is assigned by the Kirón Academy team. Once registered, you'll receive your login details by email.",
  "Contactar a Academia por WhatsApp": "Contact Academy on WhatsApp",
  /* QA del 24/12/2026: confirmaciones. */
  "Salir del examen": "Leave the exam",
  "Si sales ahora se pierden las respuestas que no has enviado. El intento sigue contando y el tiempo no se detiene.": "If you leave now, the answers you haven't submitted are lost. The attempt still counts and the timer keeps running.",
  "Enviar examen": "Submit exam",
  "Te falta 1 pregunta por responder. Si envías ahora, cuenta como incorrecta.": "You have 1 unanswered question. If you submit now, it counts as incorrect.",
  "Te faltan {n} preguntas por responder. Si envías ahora, cuentan como incorrectas.": "You have {n} unanswered questions. If you submit now, they count as incorrect.",
  "Enviar de todos modos": "Submit anyway",
};

export const I18N_EXTRA_ACADEMIA_RX: ReadonlyArray<readonly [string, string]> = [
  ["^Usaste (\\d+) de (\\d+) intentos\\.$", "You used $1 of $2 attempts."],
  ["^(\\d+) minutos$", "$1 minutes"],
  ["^Quedan (\\d+) minutos$", "$1 minutes left"],
  ["^Quedan (\\d+) segundos$", "$1 seconds left"],
  ["^(\\d+) de (\\d+) respondidas$", "$1 of $2 answered"],
  ["^(\\d+) lecciones en video y un examen final de (\\d+) preguntas \\(mínimo (\\d+) %\\)\\.$", "$1 video lessons and a final exam with $2 questions (minimum $3%)."],
  ["^Te quedarán ([\\d,]+)\\.$", "You'll have $1 left."],
  ["^Simular (\\d+) minutos vistos$", "Simulate $1 minutes watched"],
  ["^Constancia de asistencia y \\+(\\d+) puntos Club MVZ al ver al menos (\\d+) minutos en vivo$", "Attendance certificate and +$1 Vet Club points when you watch at least $2 minutes live"],
  ["^Lección marcada como completada · \\+(\\d+) puntos Club MVZ$", "Lesson marked as completed · +$1 Vet Club points"],
  ["^Tu acceso a este curso cerró el (.+)\\. Tus certificados emitidos se conservan\\.$", "Your access to this course closed on $1. Your issued certificates are kept."],
  ["^Este curso cerró el (.+)\\.$", "This course closed on $1."],
];
