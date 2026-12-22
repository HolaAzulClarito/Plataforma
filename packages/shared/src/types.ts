/* Tipos de dominio de la plataforma Kirón. Fuente de verdad para web y api. */

export type Lang = "es" | "en";
export type Role = "mvz" | "admin";

/* ---------- Catálogo ---------- */
export interface Product {
  name: string;
  slug: string;
  cat: string;
  img: string;
  isNew?: boolean;
  featured?: boolean;
  /* Ficha estructurada: solo algunos productos la tienen. */
  active?: string;
  form?: string;
  species?: string[];
  pres?: string;
  via?: string;
  reg?: string;
  desc?: string;
  related?: string[];
  indications?: string[];
  /* Administración de productos (ADR-009). Todos opcionales: los productos semilla no los traen.
     Sin valor equivale al default de expandProduct() (publicado, en existencia, sin galería). */
  shortDesc?: string;
  /* Galería adicional; la imagen principal es `img`. */
  images?: string[];
  /* Categorías adicionales; la principal es `cat`. */
  categories?: string[];
  inventoryStatus?: InventoryStatus;
  stock?: number;
  sku?: string;
  status?: ProductStatus;
  /* ISO 8601. Si es futura, el producto no se ve en el sitio hasta esa fecha. */
  publishedAt?: string;
}

export type ProductStatus = "published" | "draft";
export type InventoryStatus = "in_stock" | "out_of_stock" | "on_backorder";

/* ---------- Academia ---------- */
export type CourseTone = "a" | "b" | "c" | "d" | "e" | "f";

export interface Course {
  slug: string;
  title: string;
  /* Clasificación principal para separar secciones en la Academia y el Admin. */
  tipo?: CourseKind;
  cat: string;
  /* Número de lecciones + 1 (el último elemento es el examen final). */
  lessons: number;
  rating: number;
  reviews: number;
  /* Precio informativo en MXN. Nunca dispara un cobro: el acceso lo da la inscripción aprobada. */
  price: number;
  was?: number;
  tone: CourseTone;
  img?: string;
  /* Fecha de creación ISO (AAAA-MM-DD o con hora); solo la trae el listado público, para ordenar del más nuevo al más viejo. */
  creado?: string;
  /* Fecha de baja/cierre global del curso (ISO AAAA-MM-DD); ese día todos los alumnos pierden acceso. */
  fechaBaja?: string;
}

export type CourseState = "publicado" | "borrador" | "programado" | "privado" | "papelera";

export interface CourseModule {
  k: number;
  nombre?: string;
  /* Índices de lección, inclusivos. */
  from: number;
  to: number;
}

export type EnrollmentState = "approved" | "pending" | "cancelled";

export interface Enrollment {
  id: number;
  /* Nombre del alumno (demo). En producción será un id de usuario. */
  u: string;
  /* Slug del curso. */
  s: string;
  st: EnrollmentState;
  /* Fecha DD/MM/AAAA. */
  f: string;
  por: string;
  /* Fecha de baja individual opcional (ISO AAAA-MM-DD), usada en inscripciones manuales. */
  venceEl?: string;
  /* Seguimiento de inscripción automática y recordatorio de activación (K-09, K-10, K-12), ISO AAAA-MM-DD. */
  asignadoEn?: string;
  bienvenidaEnviadaEn?: string;
  recordatorioEnviadoEn?: string;
  activadoEn?: string;
}

export type GradeCalc = "mas_alta" | "promedio" | "primer_intento" | "ultimo_intento";
export type ExamLayout = "una" | "todas";
export type ExamOrder = "aleatorio" | "fijo";
export type ExamFeedback = "defecto" | "revelar" | "reintentar";

export interface ExamConfig {
  /* Habilitar o deshabilitar el examen final (default: true). */
  habilitado?: boolean;
  /* Porcentaje mínimo para aprobar (0-100). */
  aprobatoria: number;
  /* 0 = sin límite. */
  intentos: number;
  /* Minutos; 0 = sin límite. */
  tiempo: number;
  /* 0 = todas las preguntas. */
  maxPreg: number;
  /* Fecha ISO AAAA-MM-DD de apertura; vacío = sin restricción. */
  desbloqueo: string;
  /* Fecha ISO AAAA-MM-DD de cierre; vacío = sin fecha de cierre. */
  cierre?: string;
  layout: ExamLayout;
  orden: ExamOrder;
  lcAbierta: number;
  retro: ExamFeedback;
  calculo: GradeCalc;
}

export type QuestionType = "om" | "vf" | "rm";

export interface Question {
  t: QuestionType;
  q: string;
  o: string[];
  /* Índices de las opciones correctas. */
  c: number[];
}

export interface AnswerResult {
  i: number;
  v: number[];
  ok: boolean;
}

export interface ExamAttempt {
  n: number;
  /* Calificación 0-10 con un decimal. */
  nota: number;
  ok: boolean;
  /* Segundos usados. */
  t: number;
  /* Fecha DD/MM/AAAA. */
  f: string;
  ans: AnswerResult[];
}

export interface CertVar {
  x: number;
  y: number;
  size: number;
  on: boolean;
  /* Diseños originales de Kirón (20261223000000): ancho máximo del dato en % de la hoja (el nombre se achica para caber),
     peso y color de la letra. Sin ellos, los valores del editor. */
  w?: number;
  peso?: number;
  color?: string;
}

export type CertVarKey = "nombre" | "curso" | "fecha" | "folio" | "qr";

/* Orientación de la hoja de la constancia: horizontal (carta apaisada) o vertical. */
export type CertOrientation = "horizontal" | "vertical";

export interface CertTemplate {
  id: string;
  nombre: string;
  estado: "published" | "draft";
  orientacion: CertOrientation;
  cursos: string[];
  vars: Record<CertVarKey, CertVar>;
  /* Ancho / alto de la imagen del diseño original: la hoja toma esa proporción para no deformarlo. */
  aspecto?: number;
  /* Constancias de cursos (por omisión) o de webinars. En demo, `cursos` guarda los slugs de los webinars que lo usan. */
  tipo?: "curso" | "webinar";
}

/* ---------- Webinars ---------- */
export interface NextWebinar {
  /* Fecha ISO AAAA-MM-DD. */
  date: string;
  /* Inicio con zona horaria, ISO 8601. */
  startsAt: string;
  dow: string;
  day: string;
  month: string;
  year: string;
  time: string;
  title: string;
  sub: string;
  deg: string;
  speaker: string;
  img: string;
  /* Dirección de la landing. Sin valor (datos de ejemplo) la landing es /webinar/proximo. */
  slug?: string;
  /* "zoom": la liga llega por correo; no hay sala en el sitio. Sin valor (datos de ejemplo): sala del sitio. */
  modo?: WebinarMode;
}

export interface Webinars {
  next: NextWebinar;
  past: unknown[];
}

/* ---------- Red comercial ---------- */
/* [nombre, puesto, usuario de correo, teléfono] */
export type RepPerson = [string, string, string, string];

export interface RepZone {
  zone: string;
  states: string;
  people: RepPerson[];
}

export interface Distributor {
  name: string;
  city: string;
  cp: string;
  km: number;
  x: number;
  y: number;
  stock: boolean;
}

/* [título, id de YouTube, etiqueta opcional] */
export type Video = [string, string, string?];

/* ---------- Club MVZ ---------- */
/* [nombre de la regla, puntos, frecuencia] */
export type PointsRule = [string, number, string];
/* [nombre del premio, puntos, icono, id] */
export type Reward = [string, number, string, string];

/* ---------- Academia v2.5 (API) ---------- */
/* Ajustes globales de la academia: aplican a todos los cursos por igual. */
export interface AcademySettings {
  enfoque: boolean;
  resumen: boolean;
  adminSinInsc: boolean;
  login: boolean;
  expira: boolean;
  pct: number;
  /* true = el alumno ve solo su calificación final, nunca el detalle de respuestas. */
  ocultar: boolean;
  /* true = el alumno puede marcar la casilla "Lección completa" para completar y avanzar sin esperar al 100 % del video. */
  marcarVisto: boolean;
}

export interface Student {
  nombre: string;
  /* Correos ficticios @correo-ejemplo.mx, salvo el médico de demo. */
  correo: string;
  /* Fecha de registro DD/MM/AAAA. */
  registro: string;
}

export type AttemptRequestState = "pendiente" | "autorizado" | "rechazado";

/* Solicitud de intento adicional del examen final. */
export interface AttemptRequest {
  id: number;
  u: string;
  s: string;
  estado: AttemptRequestState;
  f: string;
}

export type EditorQuestionType = "om" | "vf" | "rm" | "rel" | "ab";

export interface BankQuestion {
  id: number;
  texto: string;
  tipo: EditorQuestionType;
  tema: string;
  usos: number;
}

export interface Automation {
  id: number;
  nombre: string;
  disparador: string;
  mensaje: string;
  activa: boolean;
  correo: boolean;
  panel: boolean;
  /* Plazo configurable en días (p. ej. 1, 3 o 5 días en Recordatorio de activación, K-12). */
  dias?: number;
}

export type CertificateKind = "curso" | "diplomado" | "webinar";
export type CertificateOrigin = "migrada" | "academia" | "webinar";

/* Constancia emitida: registro propio que no cambia aunque cambie la plantilla o el curso. */
export interface Certificate {
  folio: string;
  u: string;
  tipo: CertificateKind;
  /* Slug del curso o del webinar. */
  ref: string;
  titulo: string;
  fecha: string;
  origen: CertificateOrigin;
  plantilla: string | null;
}

/* ---------- Club MVZ v2.5 ---------- */
/* registro: completar el registro (nombre y teléfono), una sola vez por cuenta (K-38, 22/12/2026). */
export type RuleId = "cedula" | "registro" | "webinar" | "curso" | "leccion";
export const RULE_IDS = ["cedula", "registro", "webinar", "curso", "leccion"] as const satisfies readonly RuleId[];

export interface ClubRule {
  id: RuleId;
  nombre: string;
  puntos: number;
  frecuencia: string;
}

/* Si cursoSlug (o el id) coincide con el slug de un curso, el canje inscribe al médico en ese curso. */
export interface ClubReward {
  id: string;
  nombre: string;
  puntos: number;
  icono: string;
  descripcion?: string;
  imagen?: string | null;
  /* Fecha ISO YYYY-MM-DD de vencimiento opcional; "" o undefined = sin vencimiento. */
  venceEl?: string;
  /* true por defecto; false = pausado para nuevos canjes. */
  activo?: boolean;
  /* Slug del curso vinculado (al canjear inscribe al médico y el botón "Ver curso" lo lleva ahí). */
  cursoSlug?: string;
  /* Enlace opcional (ruta interna /... o https://...) para premios que no son cursos. */
  enlace?: string;
}

/* ---------- Médicos y páginas ---------- */
export interface CedulaVerification {
  id: number;
  nombre: string;
  /* Cédula enmascarada. */
  cedula: string;
  verificado: boolean;
}

export type PageState = "Publicada" | "Borrador";

export interface SitePage {
  id: number;
  titulo: string;
  url: string;
  estado: PageState;
  /* Última edición DD/MM/AAAA. */
  edicion: string;
  bloques: string[];
  seo: { titulo: string; descripcion: string; idioma: Lang };
}

/* ---------- Webinars v2.5 ---------- */
/* "facebook": evento en Facebook Live; la liga se manda a los inscritos y la ven en la landing (aclaración del 09/12/2026).
   "zoom": evento en Zoom con la liga por correo (decisión del 08/12/2026, ya no se usa en eventos nuevos). "cloudflare" y "youtube" en vivo quedan del
   modelo anterior (transmisión dentro del sitio); "youtube" también es el modo de las grabaciones. */
export type WebinarMode = "cloudflare" | "youtube" | "zoom" | "facebook";

/* Especie a la que va dirigido el webinar (K-20). "ambos" aparece al filtrar por perro y por gato. */
export const ESPECIES_WEBINAR = ["perro", "gato", "ambos"] as const;
export type EspecieWebinar = (typeof ESPECIES_WEBINAR)[number];
/* Etiqueta en español (la UI la traduce con i18n). */
export const ESPECIE_ETIQUETA: Record<EspecieWebinar, string> = { perro: "Perro", gato: "Gato", ambos: "Perro y gato" };
/* Filtro por especie: "perro" incluye los de perro y los de ambos; lo mismo con "gato". */
export const coincideEspecie = (especie: EspecieWebinar | null, filtro: EspecieWebinar | ""): boolean =>
  !filtro || especie === filtro || (filtro !== "ambos" && especie === "ambos");

export interface WebinarSummary {
  slug: string;
  titulo: string;
  subtitulo: string;
  tituloEn: string;
  subtituloEn: string;
  /* Descripción del webinar (opcional; en inglés, si falta, se usa la de español). */
  descripcion: string;
  descripcionEn: string;
  grado: string;
  ponente: string;
  /* Inicio con zona horaria, ISO 8601. */
  inicio: string;
  /* DD/MM/AAAA */
  fecha: string;
  /* HH:MM, centro de México. */
  hora: string;
  /* Minutos. */
  duracion: number;
  /* Minutos en vivo para contar asistencia. */
  umbral: number;
  flyer: string | null;
  modo: WebinarMode;
  publicado: boolean;
  /* Categoría o especialidad (p. ej. Parasitología); "" = sin categoría (K-20). */
  categoria: string;
  /* null = sin especificar (K-20). */
  especie: EspecieWebinar | null;
}

/* ---------- Editor de cursos nuevos ---------- */
export type CourseKind = "Curso" | "Diplomado";

export interface EditorQuestion {
  tipo: EditorQuestionType;
  texto: string;
  puntos: number;
  requerida: boolean;
  mezclar: boolean;
  explicacion: string;
  opciones: string[];
  correctas: number[];
  pares: [string, string][];
  modelo: string;
}

export interface EditorAttachment {
  nombre: string;
  /* Bytes. */
  tam: number;
  key: string;
}

export interface EditorLesson {
  titulo: string;
  /* Video de Bunny Stream: solo librería e ID. El token de reproducción se firma en el servidor. */
  video: { lib: string; vid: string };
  /* Duración min:seg. */
  dur: string;
  adjuntos: EditorAttachment[];
  /* Fecha ISO AAAA-MM-DD; vacío = sin restricción. */
  desbloqueo: string;
}

export interface EditorModule {
  nombre: string;
  lecciones: EditorLesson[];
}

/* Examen final del curso (uno solo, en el módulo de cierre). */
export interface EditorExam extends ExamConfig {
  titulo: string;
  preguntas: EditorQuestion[];
}

export interface EditorCourse {
  id: string;
  /* Slug público, fijo desde la creación. */
  slug: string;
  titulo: string;
  tituloEn: string;
  tipo: CourseKind;
  categoria: string;
  instructor: string;
  nivel: string;
  /* MXN enteros, informativos. */
  precioRegular: number;
  precio: number;
  estado: CourseState;
  /* Fecha de creación DD/MM/AAAA. */
  fecha: string;
  /* Fecha ISO de publicación programada. */
  fechaProg: string;
  /* Fecha ISO de baja/cierre global del curso (vacío = sin cierre). */
  fechaBaja?: string;
  /* HTML limpio en el servidor con una lista de etiquetas permitidas. */
  descripcion: string;
  portada: string | null;
  modulos: EditorModule[];
  examen: EditorExam;
  /* Solo en cursos que vienen del catálogo: se conservan su calificación pública y su color de tarjeta. */
  rating?: number;
  reviews?: number;
  tone?: CourseTone;
}
