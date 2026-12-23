/* Textos nuevos de la versión React (no existían en el demo v2.4.1) y correcciones acordadas.
   Las llaves de aquí ganan sobre en.ts. Agrega aquí cada texto fijo nuevo en español con su traducción. */
export const I18N_EXTRA: Readonly<Record<string, string>> = {
  // Distribuidores en México (17/12/2026), como el sitio actual
  "Conviértete en distribuidor en México": "Become a distributor in Mexico",
  "Contamos con más de 60 distribuidores a nivel nacional.": "We have more than 60 distributors nationwide.",
  "También te puede interesar": "You may also be interested in",
  "Elige un archivo": "Choose a file",
  "o arrástralo aquí": "or drag it here",
  "PDF, PowerPoint o Word": "PDF, PowerPoint or Word",
  // Iguales en ambos idiomas (se declaran para que el test de faltantes no los marque)
  "Webinars": "Webinars",
  "Laboratorios Kirón México": "Laboratorios Kirón México",
  "Laboratorios Kirón": "Laboratorios Kirón",
  "Laboratorios Kirón México · kironmexico.com · Generado desde la plataforma": "Laboratorios Kirón México · kironmexico.com · Generated from the platform",
  "© 2026 Laboratorios Kirón México": "© 2026 Laboratorios Kirón México",
  "WhatsApp": "WhatsApp",
  "MVZ": "DVM",
  "PMVZ": "PMVZ",
  "EMVZ": "EMVZ",

  // Ficha de producto (Producto.tsx)
  "Ampliar": "Zoom in",
  "Información del producto": "Product information",

  // Demo bar y encabezado (antes vivían en la tabla T de app.js con HTML)
  "Prototipo navegable · Azul Clarito.": "Clickable prototype · Azul Clarito.",
  "Productos, cursos, webinar y representantes vienen de kironmexico.com; médicos, alumnos y puntos son de ejemplo.":
    "Products, courses, webinar and sales reps come from kironmexico.com; vets, students and points are sample data.",
  "Cuidando la salud de": "Caring for the health of",
  "tu mejor amigo": "your best friend",
  "Productos veterinarios innovadores y educación continua para el médico veterinario, en un solo lugar.":
    "Innovative veterinary products and continuing education for veterinarians, all in one place.",
  "Busca por producto o clasificación": "Search by product or category",
  "¿Qué producto buscas?": "What product are you looking for?",
  "Escribe el nombre, el principio activo o la indicación y verás coincidencias al instante.": "Type the name, active ingredient or indication and see matches instantly.",
  "Más buscados": "Most searched",
  "Actualiza tus datos": "Update your details",
  "Falta tu nombre y tu teléfono": "Your name and phone number are missing",
  "Falta tu nombre": "Your name is missing",
  "Falta tu teléfono": "Your phone number is missing",
  "Tu nombre aparece en tus certificados.": "Your name appears on your certificates.",
  "Agrega tu teléfono para tener tus datos de contacto al día.": "Add your phone number to keep your contact details up to date.",
  "Actualizar mis datos": "Update my details",
  "Cerrar aviso": "Close notice",
  "Diplomados y Cursos": "Diplomas and courses",
  "Versión en español": "Versión en español",
  "Versión en inglés": "English version",
  "Menú principal": "Main menu",
  "Cerrar menú": "Close menu",

  // Webinar concluido (corrección 3)
  "Webinar concluido": "Webinar ended",
  "Webinar concluido · ver grabaciones": "Webinar ended · see recordings",
  "Este webinar ya se transmitió. Las grabaciones están disponibles con sesión iniciada.":
    "This webinar has already aired. Recordings are available when signed in.",
  "Ver grabaciones": "See recordings",
  "En vivo": "Live",

  // Mock del panel en el inicio (corrección 2: sin cifras fijas)
  "Tu saldo": "Your balance",
  "Tu avance": "Your progress",
  "Con folio y QR": "With number and QR",
  "Cursos en curso": "Courses in progress",

  // Precios (corrección 1)
  "IVA incluido": "VAT included",
  "+ IVA": "+ VAT",

  // Estados de carga y error de la API
  "Cargando…": "Loading…",
  "No pudimos cargar esta información.": "We couldn't load this information.",
  "Reintentar": "Retry",
  "En migración": "Being migrated",
  "Esta sección se está migrando a la nueva plataforma. Mientras tanto, puedes volver al inicio.":
    "This section is being migrated to the new platform. In the meantime, you can go back home.",
  "Ir al inicio": "Go home",

  // Asistente (corrección del texto de exámenes; el resto de respuestas ya es bilingüe en el código)
  "Asistente de la Academia": "Academy assistant",
  "¿Dudas?": "Questions?",
  "Tu pregunta": "Your question",
  "Escribe tu pregunta": "Type your question",

  // Sitio público: piezas que en el demo iban unidas a datos
  "Buenas tardes": "Good afternoon",
  "Cuenta regresiva": "Countdown",
  "para": "for",
  "en": "in",
  "y": "and",
  "lecciones": "lessons",
  "limpia los filtros": "clear the filters",
  "Limpiar búsqueda": "Clear search",
  "No encontramos productos con ese criterio. Prueba con otro nombre o": "We couldn't find products matching that. Try another name or",
  "México, Centroamérica, Sudamérica, Medio Oriente y África occidental.": "Mexico, Central America, South America, the Middle East and West Africa.",
  "Kirón": "Kirón",
  "Guatemala": "Guatemala",
  "Honduras": "Honduras",
  "Nicaragua": "Nicaragua",
  "Costa Rica": "Costa Rica",
  "Supervisor": "Supervisor",
  "Videos": "Videos",
  "min": "min",
  "ENERO": "JANUARY", "FEBRERO": "FEBRUARY", "MARZO": "MARCH", "ABRIL": "APRIL", "MAYO": "MAY", "JUNIO": "JUNE",
  "JULIO": "JULY", "AGOSTO": "AUGUST", "SEPTIEMBRE": "SEPTEMBER", "OCTUBRE": "OCTOBER", "NOVIEMBRE": "NOVEMBER", "DICIEMBRE": "DECEMBER",
  "Lunes": "Monday", "Miércoles": "Wednesday", "Jueves": "Thursday", "Viernes": "Friday", "Sábado": "Saturday", "Domingo": "Sunday",

  // Sesión real (VITE_AUTH_MODE=supabase). Mensajes de la API (AUTH_MENSAJES en packages/shared/src/auth.ts y lib/db.ts)
  "Correo o contraseña incorrectos": "Incorrect email or password",
  "Demasiados intentos. Intenta más tarde.": "Too many attempts. Try again later.",
  "Inicia sesión para continuar": "Sign in to continue",
  "No tienes permiso para esta acción": "You don't have permission for this action",
  "Si el correo está registrado, te enviaremos instrucciones para restablecer tu contraseña.":
    "If the email is registered, we'll send you instructions to reset your password.",
  "La cédula debe tener solo dígitos, hasta 8": "The license number must contain only digits, up to 8",
  "Servicio no disponible. Intenta de nuevo en unos minutos.": "Service unavailable. Try again in a few minutes.",
  "No pudimos conectar con el servidor.": "We couldn't connect to the server.",
  "El servidor respondió en un formato inesperado.": "The server responded in an unexpected format.",
  // Inicio de sesión y recuperación de contraseña
  "Escribe un correo válido y tu contraseña.": "Enter a valid email and your password.",
  "Escribe un correo válido.": "Enter a valid email.",
  "Entrando…": "Signing in…",
  "¿Olvidaste tu contraseña?": "Forgot your password?",
  "Recuperar contraseña": "Recover password",
  "Escribe el correo de tu cuenta y te enviaremos instrucciones para restablecer tu contraseña.":
    "Enter your account email and we'll send you instructions to reset your password.",
  "Enviando…": "Sending…",
  "Enviar instrucciones": "Send instructions",
  "Volver a iniciar sesión": "Back to sign in",
  // Restablecer contraseña (/restablecer)
  "Restablecer contraseña": "Reset password",
  "Contraseña nueva": "New password",
  "Confirma la contraseña nueva": "Confirm the new password",
  "Entre 8 y 72 caracteres. Al guardarla se cierran tus sesiones abiertas en otros dispositivos.":
    "8 to 72 characters. Saving it signs you out on your other devices.",
  "Guardar contraseña": "Save password",
  "Pedir un enlace nuevo": "Request a new link",
  "Las contraseñas no coinciden.": "The passwords don't match.",
  "Restablecer la contraseña solo está disponible con el inicio de sesión real.": "Password reset is only available with real sign-in.",
  "El enlace para restablecer tu contraseña no es válido o ya venció. Pide uno nuevo.":
    "The password reset link is invalid or has expired. Request a new one.",
  "La contraseña debe tener entre 8 y 72 caracteres.": "The password must be 8 to 72 characters long.",
  "Listo. Ya puedes iniciar sesión con tu nueva contraseña.": "Done. You can now sign in with your new password.",
  "No se aceptó esa contraseña. Pide un enlace nuevo y elige otra de al menos 8 caracteres.":
    "That password wasn't accepted. Request a new link and choose another one with at least 8 characters.",
  "El acceso del equipo requiere doble factor y todavía no está disponible en esta versión.":
    "Team access requires two-factor authentication and isn't available in this version yet.",
  "Volver al acceso de médicos": "Back to vet sign-in",
  "Acceso del equipo": "Team access",
  "Acceso de pruebas sin doble factor. En producción el equipo entra con doble factor.":
    "Test access without two-factor authentication. In production the team signs in with two-factor authentication.",
  "Sesión iniciada": "Signed in",
  // Registro de médicos (pestaña Crear cuenta) y activación (/confirmar)
  "Confirma la contraseña": "Confirm the password",
  "Entre 8 y 72 caracteres.": "8 to 72 characters.",
  "Creando cuenta…": "Creating account…",
  "Para crear tu cuenta debes aceptar el aviso de privacidad.": "You must accept the privacy notice to create your account.",
  "Revisa los datos del formulario.": "Check the form details.",
  "Si ya tenías cuenta en el sitio actual, no la crees de nuevo: entra con la misma contraseña.":
    "If you already had an account on the current site, don't create a new one: sign in with the same password.",
  "Revisa tu correo: te enviamos un enlace para activar tu cuenta. Si ese correo ya estaba registrado, te enviamos instrucciones para entrar.":
    "Check your email: we sent you a link to activate your account. If that email was already registered, we sent you instructions to sign in.",
  "El enlace para activar tu cuenta no es válido o ya venció. Si ya la activaste, inicia sesión; si no, regístrate de nuevo.":
    "The account activation link is invalid or has expired. If you already activated it, sign in; if not, sign up again.",
  "Activar cuenta": "Activate account",
  "Activar mi cuenta": "Activate my account",
  "Activando…": "Activating…",
  "Cuenta activada": "Account activated",
  "Confirma tu correo para activar tu cuenta y entrar a tu panel.": "Confirm your email to activate your account and go to your dashboard.",
  "Activar la cuenta solo está disponible con el inicio de sesión real.": "Account activation is only available with real sign-in.",
  "Completa tu perfil para continuar": "Complete your profile to continue",
  "Tu sesión terminó. Inicia sesión de nuevo.": "Your session ended. Please sign in again.",
  "Verificando tu sesión…": "Checking your session…",
  // Mi perfil (/panel/perfil)
  "Mi perfil": "My profile",
  "Perfil completo": "Profile complete",
  "Perfil incompleto": "Profile incomplete",
  "Mantén tus datos al día.": "Keep your details up to date.",
  "Completa tu perfil para continuar. Tu nombre aparece en tus certificados.": "Complete your profile to continue. Your name appears on your certificates.",
  "Nombre completo": "Full name",
  "Opcional. Solo dígitos, hasta 8.": "Optional. Digits only, up to 8.",
  "Selecciona una opción": "Select an option",
  "Médico veterinario": "Veterinarian",
  "Estudiante": "Student",
  "Otro": "Other",
  "Consulta cómo tratamos tus datos en el": "Learn how we handle your data in the",
  "Escribe tu nombre completo.": "Enter your full name.",
  "Profesión (siglas)": "Profession (initials)",
  "Opcional. Por ejemplo: MVZ.": "Optional. For example: MVZ.",
  "Guardando…": "Saving…",
  "Guardar perfil": "Save profile",
  "Perfil actualizado": "Profile updated",
  // Verificación de la sesión, configuración y webinars con sesión real (fix/login-webinars-datos-falsos)
  "No pudimos verificar tu sesión.": "We couldn't verify your session.",
  "El servidor no tiene activado el inicio de sesión real. Avisa al equipo de soporte.":
    "The server doesn't have real sign-in enabled. Please let the support team know.",
  "Configuración inconsistente: esta web está compilada en modo demo y la API usa la sesión real. El inicio de sesión de esta página es simulado y no da acceso a ninguna cuenta. Compila la web con VITE_AUTH_MODE=supabase.":
    "Inconsistent configuration: this site was built in demo mode and the API uses real sessions. Sign-in on this page is simulated and doesn't give access to any account. Build the site with VITE_AUTH_MODE=supabase.",
  "Configuración inconsistente: esta web usa la sesión real, pero la API está en modo demo. Nadie puede iniciar sesión hasta que la API use AUTH_MODE=supabase.":
    "Inconsistent configuration: this site uses real sessions, but the API is in demo mode. Nobody can sign in until the API uses AUTH_MODE=supabase.",
  "La asistencia en vivo todavía no se mide en esta versión: este webinar no genera constancia ni puntos por ahora.":
    "Live attendance isn't measured in this version yet: this webinar doesn't issue a certificate or points for now.",
  "La asistencia en vivo todavía no se mide en esta versión. Tu registro al webinar sigue activo.":
    "Live attendance isn't measured in this version yet. Your webinar registration is still active.",
  "El reproductor de la transmisión todavía no está conectado en esta versión.": "The stream player isn't connected in this version yet.",
  "Médico sin nombre en su perfil": "Vet without a name in their profile",
  // Webinars en Supabase: sin webinars programados y registro cerrado
  "No hay webinars programados": "No webinars scheduled",
  "Páginas de productos": "Product pages",
  "Videos de producto y tutoriales para el médico veterinario.": "Product videos and tutorials for veterinarians.",
  "Por ahora no hay webinars próximos. Te avisaremos cuando se publique el siguiente.":
    "There are no upcoming webinars for now. We'll let you know when the next one is published.",
  "Webinar no encontrado": "Webinar not found",
  // Academia: próximos webinars y grabaciones (08/12/2026)
  "Grabación": "Recording",
  "Ver y registrarme": "View and register",
  "Grabación del webinar": "Webinar recording",
  "Puedes ver este webinar cuando quieras desde esta página.": "You can watch this webinar anytime from this page.",
  "Grabación disponible con sesión iniciada": "Recording available when signed in",
  "Inicia sesión o crea tu cuenta para ver la grabación de este webinar.": "Sign in or create your account to watch this webinar's recording.",
  "Todavía no hay grabaciones. Aquí aparecerán los webinars anteriores en cuanto se suba su video.":
    "There are no recordings yet. Past webinars will appear here as soon as their video is uploaded.",
  "Grabaciones disponibles con sesión iniciada": "Recordings available when signed in",
  "Inicia sesión o crea tu cuenta para ver los webinars anteriores.": "Sign in or create your account to watch past webinars.",
  // Webinars en Zoom, Ver más y búsqueda (08/12/2026)
  "Ver más": "See more",
  "Próximos webinars": "Upcoming webinars",
  "Ver más webinars próximos": "See more upcoming webinars",
  "Ver más grabaciones": "See more recordings",
  "Ningún webinar coincide con tu búsqueda.": "No webinar matches your search.",
  "Webinars en vivo por Zoom. Regístrate con tu cuenta de médico y la liga te llegará a tu correo.":
    "Live webinars on Zoom. Register with your vet account and the link will be sent to your email.",
  "Grabaciones de los webinars de Kirón. Disponibles con sesión iniciada.": "Recordings of Kirón's webinars. Available when signed in.",
  "Volver a la Academia": "Back to the Academy",
  "Buscar por título o ponente": "Search by title or speaker",
  "Buscar por título, ponente o categoría": "Search by title, speaker or category",
  "Perro y gato": "Dog and cat",
  "Registro confirmado. La liga de Zoom te llegará a tu correo.": "Registration confirmed. The Zoom link will be sent to your email.",
  "Webinar exclusivo para médicos veterinarios": "Webinar exclusive to veterinarians",
  "Inicia sesión o crea tu cuenta para registrarte. La liga de Zoom te llegará a tu correo.":
    "Sign in or create your account to register. The Zoom link will be sent to your email.",
  "Regístrate al webinar": "Register for the webinar",
  "El webinar es en Zoom. Con tu registro, la liga para entrar te llegará a tu correo.":
    "The webinar is on Zoom. Once you register, the link to join will be sent to your email.",
  "El webinar empieza en": "The webinar starts in",
  "El webinar está en vivo en Zoom": "The webinar is live on Zoom",
  "Entra con la liga de Zoom que te llegará a tu correo. Si no la encuentras, revisa tu carpeta de correo no deseado.":
    "Join with the Zoom link sent to your email. If you can't find it, check your spam folder.",
  // Registro tardío a un webinar concluido (23/12/2026)
  "¿No alcanzaste a registrarte?": "Didn't get to register?",
  // Vista medida de la grabación para el registro tardío (23/12/2026)
  "Regístrate y ve la grabación: al completar el 85 % recibes la constancia de este webinar en tu panel.":
    "Register and watch the recording: once you complete 85%, you get this webinar's certificate in your dashboard.",
  "Registrarme y ver la grabación": "Register and watch the recording",
  "Registrando…": "Registering…",
  "Avance de la grabación": "Recording progress",
  "Adelantar el video o verlo a 1.5x o 2x no cuenta. Puedes pausar y continuar después: tu avance se guarda.":
    "Skipping ahead or watching at 1.5x or 2x doesn't count. You can pause and continue later: your progress is saved.",
  "No pudimos medir tu avance. Si usas un bloqueador de contenido, desactívalo en este sitio y recarga la página.":
    "We couldn't track your progress. If you use a content blocker, turn it off for this site and reload the page.",
  "Para tu constancia, la grabación se ve a velocidad normal.": "For your certificate, the recording plays at normal speed.",
  "Registro confirmado. Ve la grabación para liberar tu constancia.": "Registration confirmed. Watch the recording to unlock your certificate.",
  "Este webinar ya concluyó y no tiene grabación: el registro está cerrado.": "This webinar has ended and has no recording: registration is closed.",
  "Tu constancia": "Your certificate",
  "Gracias por registrarte. Tu constancia ya está en tu panel.": "Thanks for registering. Your certificate is now in your dashboard.",
  "Cuando se suba la grabación, la encontrarás en Grabaciones de la Academia con tu sesión de médico.":
    "Once the recording is uploaded, you'll find it in the Academy's Recordings when signed in as a vet.",
  "El reproductor aparece en esta página a la hora del evento.": "The player appears on this page at the time of the event.",
  // Constancias de webinar y panel con Zoom (08/12/2026)
  "Ya estás registrado. La liga de Zoom te llegará a tu correo.": "You're registered. The Zoom link will be sent to your email.",
  "Regístrate y la liga de Zoom te llegará a tu correo.": "Register and the Zoom link will be sent to your email.",
  "Registro a webinar": "Webinar registration",
  "Gracias por registrarte. Tu constancia ya está en tu panel. Cuando se suba la grabación, la encontrarás en Grabaciones de la Academia.":
    "Thanks for registering. Your certificate is now in your dashboard. Once the recording is uploaded, you'll find it in the Academy's Recordings.",
  // Carrusel de próximos webinars en el panel (09/12/2026)
  "En vivo ahora": "Live now",
  "Ver el webinar siguiente": "Next webinar",
  "Ver el webinar anterior": "Previous webinar",
  "carrusel": "carousel",
  "Ver cursos anteriores": "Previous courses",
  "Ver más cursos": "More courses",
  /* Mi perfil: teléfono (15/12/2026) */
  "Opcional. A 10 dígitos, o con lada internacional.": "Optional. 10 digits, or with the international code.",
  "Escribe tu teléfono a 10 dígitos (o con lada internacional, hasta 15).": "Enter your phone number with 10 digits (or with the international code, up to 15).",
  "Descargar PDF vertical": "Download portrait PDF",
  // Panel: certificados en tres pestañas, "Ver constancia", barra de descarga y nombre bloqueado (K-30 a K-33)
  "Ver constancia": "View certificate",
  "Constancia aún no disponible": "Certificate not available yet",
  "Todavía no tienes certificados de cursos.": "You don't have course certificates yet.",
  "Todavía no tienes certificados de diplomados.": "You don't have diploma program certificates yet.",
  "Descargar o imprimir": "Download or print",
  "Da clic en «Descargar o imprimir» y, en Destino, elige «Guardar como PDF» para descargarlo, o tu impresora para imprimirlo.":
    "Click “Download or print” and, under Destination, choose “Save as PDF” to download it, or your printer to print it.",
  "Así aparece tu nombre en tus constancias. Si hay un error, pide el cambio al administrador.":
    "This is how your name appears on your certificates. If there is a mistake, ask the administrator to change it.",
  "Solicitar cambio por WhatsApp": "Request the change by WhatsApp",
  "Escríbelo como quieres que aparezca en tus constancias. Después no podrás cambiarlo.":
    "Write it as you want it to appear on your certificates. You won't be able to change it later.",
  "o por correo": "or by email",
  "Escríbelo como quieres que aparezca en tus constancias. Solo podrás capturarlo una vez.":
    "Write it as you want it to appear on your certificates. You can only enter it once.",
  // Confirmación de nombre en primer acceso (K-11)
  "Tu nombre ya fue confirmado. Si hay un error, pide el cambio al administrador.":
    "Your name has already been confirmed. If there is a mistake, ask the administrator to change it.",
  "Confirma tu nombre": "Confirm your name",
  "Verifica que tu nombre esté escrito correctamente. Así aparecerá en tus constancias y certificados; después de confirmarlo ya no podrás editarlo.":
    "Make sure your name is spelled correctly. This is how it will appear on your certificates; once confirmed, you won't be able to edit it.",
  "Revisa acentos, mayúsculas y apellidos antes de confirmar.": "Check accents, capitalization and last names before confirming.",
  "Confirmar mi nombre": "Confirm my name",
  "Confirmando…": "Confirming…",
  "Nombre confirmado. Así aparecerá en tus constancias.": "Name confirmed. This is how it will appear on your certificates.",
  "Confirma o corrige tu nombre como quieres que aparezca en tus constancias. Al guardar ya no podrás editarlo.":
    "Confirm or edit your name as you want it to appear on your certificates. Once saved, you won't be able to edit it.",
  "diapositiva": "slide",
  "Tus cursos, los próximos webinars y tus puntos": "Your courses, upcoming webinars and points",
  "Tus cursos, los próximos webinars y tus puntos · datos de ejemplo": "Your courses, upcoming webinars and points · sample data",
  "Tus cursos, tus certificados y los próximos webinars": "Your courses, certificates and upcoming webinars",
  "Tus cursos, tus certificados y los próximos webinars · datos de ejemplo": "Your courses, certificates and upcoming webinars · sample data",
  // Webinars en Facebook Live (09/12/2026)
  "Registro confirmado. Aquí verás la liga de la transmisión en Facebook Live.":
    "Registration confirmed. You'll see the Facebook Live stream link here.",
  "Inicia sesión o crea tu cuenta para registrarte. Con tu registro verás aquí la liga de la transmisión en Facebook Live y podrás descargar tu constancia.":
    "Sign in or create your account to register. Once registered, you'll see the Facebook Live stream link here and be able to download your certificate.",
  "La transmisión es en vivo por Facebook Live. Con tu registro verás aquí la liga y, desde el día siguiente a las 8:00 a.m., podrás descargar tu constancia.":
    "It streams live on Facebook Live. Once registered, you'll see the link here and, from 8:00 a.m. the next day, you can download your certificate.",
  "El webinar está en vivo en Facebook": "The webinar is live on Facebook",
  "La transmisión es en vivo por Facebook Live. Tu constancia estará en tu panel desde el día siguiente a las 8:00 a.m.":
    "It streams live on Facebook Live. Your certificate will be in your dashboard from 8:00 a.m. the next day.",
  "Ver la transmisión en Facebook": "Watch the stream on Facebook",
  "Exclusivo para profesionales de la salud animal. Se transmite en vivo por Facebook Live: regístrate con tu cuenta y verás la liga en la página del webinar.":
    "Exclusive to animal health professionals. It streams live on Facebook Live: register with your account and you'll see the link on the webinar page.",
  // Tarjeta del próximo webinar con flyer (09/12/2026)
  "Ver el webinar": "View the webinar",
  "México (hora del centro)": "Mexico (Central time)",
  "La liga de la transmisión en Facebook Live la ves en la página del webinar.": "You'll find the Facebook Live stream link on the webinar page.",
  "seg": "sec",
  "Impartido por": "Presented by",
  "Constancia para todos los registrados, desde el día siguiente a las 8:00 a.m.": "Certificate for everyone registered, from 8:00 a.m. the next day.",
  "Acerca del webinar": "About the webinar",
  // Rediseño de la landing del webinar (09/12/2026)
  "Tu lugar está apartado": "Your spot is saved",
  "Ruta de navegación": "Breadcrumb",
  "Empieza en": "Starts in",
  "Webinar gratuito, exclusivo para profesionales de la salud animal.": "Free webinar, exclusively for animal health professionals.",
  "Detalles del evento": "Event details",
  "CDMX": "Mexico City",

  // Representantes (Red.tsx)
  "Promotor de ventas": "Sales promoter",
  "Asociado comercial": "Sales associate",
  "Ciudad de México, Área Metropolitana, Toluca, Morelos, Guerrero, Hidalgo, Querétaro, Guanajuato y San Luis Potosí":
    "Mexico City, Metropolitan Area, Toluca, Morelos, Guerrero, Hidalgo, Querétaro, Guanajuato and San Luis Potosí",
  "Nuevo León, Sonora, Baja California, Baja California Sur y Chihuahua": "Nuevo León, Sonora, Baja California, Baja California Sur and Chihuahua",
  "Jalisco, Nayarit, Colima, Sinaloa, Sonora, Durango, Aguascalientes y Michoacán": "Jalisco, Nayarit, Colima, Sinaloa, Sonora, Durango, Aguascalientes and Michoacán",
  "Filtrar por zona": "Filter by zone",
  "Todas las zonas": "All zones",
  "Busca tu estado o ciudad": "Search your state or city",
  "1 representante": "1 representative",
  "{n} representantes": "{n} representatives",
  "Ver todas las zonas": "View all zones",
  "¿No encuentras tu zona?": "Can't find your zone?",
  "El equipo nacional te atiende desde cualquier estado.": "The national team can help you from any state.",
  /* Inicio: secciones Tu panel y Lo que encuentras aquí (15/12/2026). */
  "Todo tu aprendizaje,": "All your learning,",
  "en una sola cuenta": "in one account",
  "Conoce la academia": "Explore the academy",
  "Lo que estudias se queda en tu cuenta": "What you study stays in your account",
  "Entras con tu correo y ahí está todo: los cursos que llevas, los webinars a los que asististe, tus constancias y tus puntos.": "Sign in with your email and it is all there: your courses in progress, the webinars you attended, your certificates and your points.",
  "Se ven dentro del sitio y tu asistencia se registra sola.": "Watch them on the site; your attendance is recorded automatically.",
  "Avanzas a tu ritmo y retomas donde te quedaste, en el celular o en la computadora.": "Learn at your own pace and pick up where you left off, on your phone or computer.",
  "Constancias con folio y QR": "Certificates with a folio number and QR code",
  "Se quedan en tu cuenta y cualquiera puede verificarlas en el sitio.": "They stay in your account and anyone can verify them on the site.",
  "Cada curso suma puntos que cambias por cursos y promociones.": "Every course earns points you can redeem for courses and promotions.",
  "Panel del médico: cursos en curso con su avance y certificados recientes para descargar en PDF": "Doctor dashboard: courses in progress with their progress and recent certificates to download as PDF",
  "Así se ve el panel del médico en la plataforma (datos de ejemplo).": "This is the doctor dashboard on the platform (sample data).",
  "cursos y diplomados": "courses and diplomas",
  "gratuitos": "free",
  "Mejor calificados": "Top rated",
  "reseñas": "reviews",
  "Países con presencia": "Countries where we operate",
  "Tus cursos": "Your courses",
  "Certificado listo": "Certificate ready",
  "Capacitación, certificados y servicios para tu práctica diaria, en un mismo lugar.": "Training, certificates and services for your daily practice, all in one place.",
  /* Búsqueda AJAX en vivo (15/12/2026). */
  "Buscando...": "Searching...",
  "Resultados sugeridos": "Suggested results",
  "Ver todos los resultados": "See all results",
  "Sin resultados para": "No results for",
  "Quitar filtro": "Clear filter",
  "Cursos para aprender a tu ritmo": "Courses to learn at your own pace",
  "Panel de usuario": "User dashboard",
  "Panel de administrador": "Admin dashboard",
  "¿Seguro que quieres cerrar sesión?": "Are you sure you want to sign out?",
  "Quitar foto": "Remove photo",
  "Se quita tu foto de perfil.": "Your profile photo will be removed.",
  // Club MVZ: página pública /club (22/12/2026)
  "Administrar el Club": "Manage the Club",
  "Ver el Club como médico": "View the Club as a vet",
  "Ir a mi Club": "Go to my Club",
  "Ver cursos y webinars": "See courses and webinars",
  "Seguir aprendiendo": "Keep learning",
  "Crear mi cuenta": "Create my account",
  "Ya tengo cuenta": "I already have an account",
  "Tarjeta de socio del Club MVZ": "MVZ Club member card",
  "puntos": "points",
  "Inicia sesión": "Sign in",
  "para ver tus puntos": "to see your points",
  "Te faltan {n} para": "{n} more points for",
  "Ya puedes canjear un premio": "You can redeem a reward now",
  "Tu primer paso:": "Your first step:",
  "Sin fecha de vencimiento": "No expiration date",
  "Te alcanza": "You have enough",
  "Canjear en mi panel": "Redeem in my dashboard",
  "Tu actualización médica también suma": "Your continuing education adds up",
  "Cada webinar en vivo, lección y curso que terminas en la Academia Kirón te da puntos. Los cambias por cursos, diplomados y promociones para tu práctica.": "Every live webinar, lesson and course you finish at the Kirón Academy earns you points. Exchange them for courses, diploma programs and promotions for your practice.",
  "Formas de sumar": "Ways to earn",
  "Premios disponibles": "Rewards available",
  "Primer canje desde": "First reward from",
  "pts": "pts",
  "Cómo funciona": "How it works",
  "Tres pasos, sin trámites": "Three steps, no paperwork",
  "Tabla de puntos": "Points table",
  "Cómo sumar puntos": "How to earn points",
  "Los puntos se acreditan solos en tu saldo. Si Kirón cambia una regla, aquí y en tu panel ves el valor vigente.": "Points are added to your balance automatically. If Kirón changes a rule, you see the current value here and in your dashboard.",
  "Premios": "Rewards",
  "Qué puedes canjear": "What you can redeem",
  "Los premios los publica Kirón y cambian durante el año. El canje se hace desde Club MVZ, en tu panel.": "Kirón publishes the rewards and they change during the year. You redeem them from MVZ Club, in your dashboard.",
  "Por ahora no hay premios publicados. Tus puntos se guardan para cuando haya.": "There are no rewards published right now. Your points are kept until there are.",
  "Sigue sumando": "Keep earning",
  "Empieza a sumar hoy": "Start earning today",
  "Tu saldo y tus canjes están en Club MVZ, dentro de tu panel.": "Your balance and redemptions are in MVZ Club, inside your dashboard.",
  "Crea tu cuenta con tu correo. Es la misma cuenta de la Academia Kirón.": "Create your account with your email. It's the same account as the Kirón Academy.",
  "Crea tu cuenta y verifica tu cédula": "Create your account and verify your license",
  "Al verificar tu cédula profesional recibes tus primeros puntos.": "When you verify your professional license, you get your first points.",
  "Aprende en la Academia Kirón": "Learn at the Kirón Academy",
  "Los webinars en vivo, las lecciones y los cursos que terminas suman puntos a tu saldo sin que hagas nada más.": "Live webinars, lessons and the courses you finish add points to your balance with nothing else to do.",
  "Canjea desde tu panel": "Redeem from your dashboard",
  "Elige un premio en Club MVZ de tu panel. Si es un curso, quedas inscrito en ese momento.": "Choose a reward in MVZ Club in your dashboard. If it's a course, you're enrolled right away.",
  "Cómo funciona el Club": "How the Club works",
  "Ver página del Club": "View Club page",
  // Representantes por ciudad y puntos por registro completo (K-38, 22/12/2026)
  "Encuentra a quién contactar en tu estado o ciudad.": "Find who to contact in your state or city.",
  "No encontramos una zona para ese estado o ciudad. Escríbenos y te ponemos en contacto con tu representante.": "We couldn't find a zone for that state or city. Write to us and we'll connect you with your representative.",
  "Completar tu registro": "Complete your registration",
  "Una sola vez, con nombre y teléfono": "Once only, with name and phone number",
  "Ver premios anteriores": "Previous rewards",
  "Ver más premios": "More rewards",
};

/* Reglas nuevas con expresión regular (se prueban antes que las del demo). */
export const I18N_EXTRA_RX: ReadonlyArray<readonly [string, string]> = [
  ["^Presencia en (\\d+) países$", "Presence in $1 countries"],
  ["^(\\d+) de (\\d+)$", "$1 of $2"],
  ["^Ir al webinar (\\d+)$", "Go to webinar $1"],
  ["^Registro completo: sumaste (\\d+) puntos en el Club MVZ\\.$", "Registration complete: you earned $1 points in the MVZ Club."],
  [
    "^Gracias por registrarte\\. Tu constancia estará disponible a partir del (.+) a las 8:00 a\\.m\\., aquí y en tu panel\\.$",
    "Thanks for registering. Your certificate will be available from $1 at 8:00 a.m., here and in your dashboard.",
  ],
  [
    "^Ya viste la grabación\\. Tu constancia estará disponible a partir del (.+) a las 8:00 a\\.m\\., aquí y en tu panel\\.$",
    "You've watched the recording. Your certificate will be available from $1 at 8:00 a.m., here and in your dashboard.",
  ],
  ["^Ve al menos el (\\d+) % de la grabación para liberar tu constancia\\. Llevas (\\d+) %\\.$", "Watch at least $1% of the recording to unlock your certificate. You've watched $2%."],
];
