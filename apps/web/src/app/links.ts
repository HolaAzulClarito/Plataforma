/* Enlaces y menús fijos del sitio (LINKS, AC_TABS y VT_TABS del demo). */

export const LINKS = {
  fb: "https://www.facebook.com/kiron.laboratoriosoficial",
  ig: "https://www.instagram.com/laboratorioskironmexico/",
  yt: "https://www.youtube.com/channel/UCfU6J7bw_hjd8xcke5NGZlQ",
  li: "https://www.linkedin.com/company/68292601/",
  wa: "https://wa.me/525543705139?text=" + encodeURIComponent("Hola, me pongo en contacto desde la página de Kirón"),
  waLabel: "55 4370 5139",
  tel: "tel:+525551127743",
  telLabel: "55 5112 7743",
  mailDist: "esantiago@kironmexico.com",
  /* Teléfono de distribuidores, el mismo del sitio actual (17/12/2026). */
  telDist: "tel:+525557433839",
  telDistLabel: "55 5743 3839",
  /* WhatsApp de Elías (administrador) para solicitar cambios de nombre (K-33, 21/12/2026): 55 4370 5139.
     Solo dígitos con lada de país. */
  waAdminNum: "525543705139",
  /* Correo del administrador para la misma solicitud (21/12/2026). */
  mailAdmin: "esantiago@kironmexico.com",
} as const;

/* Enlace de WhatsApp para pedir el cambio de nombre: el nombre lo cambia el administrador. */
export const waCambioNombre = (nombreActual: string): string =>
  `https://wa.me/${LINKS.waAdminNum}?text=` +
  encodeURIComponent(`Hola, solicito actualizar el nombre de mi cuenta en la plataforma de Kirón. Nombre actual: ${nombreActual}. Nombre correcto: `);

/* Enlace de WhatsApp para pedir acceso o información sobre un curso en Academia (K-09). */
export const waInscripcionCurso = (tituloCurso: string): string =>
  `https://wa.me/${LINKS.waAdminNum}?text=` +
  encodeURIComponent(`Hola, me interesa información para acceder al curso "${tituloCurso}" en la Academia Kirón.`);

/* La misma solicitud por correo. */
export const mailCambioNombre = (nombreActual: string): string =>
  `mailto:${LINKS.mailAdmin}?subject=${encodeURIComponent("Cambio de nombre en la plataforma de Kirón")}&body=` +
  encodeURIComponent(`Hola, solicito actualizar el nombre de mi cuenta en la plataforma de Kirón.\nNombre actual: ${nombreActual}\nNombre correcto: `);

/* Pestañas de la academia: [tab, etiqueta en español]. */
export const AC_TABS = [
  ["cursos", "Cursos"],
  ["diplomados", "Diplomados"],
  ["webinars", "Webinars"],
] as const;

/* Pestañas de la videoteca: [tab, etiqueta, ruta]. */
export const VT_TABS = [
  ["productos", "Productos", "/videoteca"],
  ["tutoriales", "Tutoriales", "/videoteca?tab=tutoriales"],
  /* "Recetas cuantificadas" salió del menú (17/12/2026); la ruta /recetas-cuantificadas sigue respondiendo. */
] as const;

/* Folio de ejemplo para "Verificar certificado". */
export const SAMPLE_FOLIO = "KI-2026-001234";
