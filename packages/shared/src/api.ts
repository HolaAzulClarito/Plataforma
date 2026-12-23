/* Contrato HTTP entre apps/web y apps/api.
   Convenciones:
   - Prefijo /api. Respuestas JSON sin sobre ({ data }): el cuerpo ES el tipo indicado.
   - Errores: { error: string } con 400 (validación), 401 (sin rol), 403 (rol insuficiente), 404, 409, 500.
   - Rol de demo en el encabezado DEMO_ROLE_HEADER: "mvz" | "admin". No es seguridad real (ADR-003).
   - El médico de demo es siempre DEMO_USER.
   Cada módulo agrega aquí su sección; no se cambian las firmas existentes sin avisar al frontend. */

import type {
  AcademySettings,
  AttemptRequest,
  AttemptRequestState,
  Automation,
  BankQuestion,
  CedulaVerification,
  CertOrientation,
  CertTemplate,
  CertVar,
  CertVarKey,
  Certificate,
  CertificateKind,
  ClubReward,
  Course,
  CourseKind,
  CourseModule,
  CourseState,
  Distributor,
  EditorCourse,
  EditorQuestion,
  EditorQuestionType,
  Enrollment,
  EnrollmentState,
  EspecieWebinar,
  ExamConfig,
  ExamLayout,
  GradeCalc,
  Lang,
  NextWebinar,
  Product,
  QuestionType,
  RepPerson,
  RepZone,
  Role,
  SitePage,
  Student,
  Video,
  WebinarMode,
  WebinarSummary,
} from "./types";
import type { DateRange } from "./format";
import type { AdminProduct } from "./productos";
import type { InventoryStatus, ProductStatus } from "./types";
import type { WebinarVista } from "./webinar-vista";

export const DEMO_ROLE_HEADER = "X-Demo-Role";
export const DEMO_USER = { name: "Dra. Laura Méndez", email: "laura.mendez@clinica.mx", initials: "LM" } as const;
export const DEMO_ADMIN = { name: "Equipo Kirón", email: "admin@kiron-demo.mx", initials: "KI" } as const;

export interface ApiError {
  error: string;
}

/* ---------- Catálogo y red comercial (público) ----------
   GET /api/categorias                 -> string[]
   GET /api/productos                  -> Product[]   (todos; el filtrado y orden se hacen en el cliente, como en el demo)
   GET /api/productos/:slug            -> ProductDetail | 404
   GET /api/representantes             -> RepsResponse
   GET /api/distribuidores             -> Distributor[]   (de ejemplo)
   GET /api/paises                     -> CountriesResponse
   GET /api/videos                     -> Video[]
   GET /api/webinars/proximo           -> NextWebinar   EXCEPCIÓN EXPLÍCITA: comparte forma de ruta con
                                       /api/webinars/:slug pero devuelve NextWebinar (contador del inicio), no
                                       WebinarSummary. "proximo" es un slug reservado: crear un webinar con él da 400.
                                       Para el WebinarSummary del próximo webinar usa GET /api/webinars (incluye "proximo").
   GET /api/cursos                     -> Course[]   (solo los visibles al público; admin ve todos con ?todos=1)
*/
export interface ProductDetail {
  product: Product;
  /* Relacionados declarados o, si no hay, hasta 4 de la misma categoría. */
  related: Product[];
}

export interface RepsResponse {
  zonas: RepZone[];
  nacionales: RepPerson[];
}

export interface CountriesResponse {
  activos: string[];
  proximamente: string[];
}

export type CatalogResponses = {
  categorias: string[];
  productos: Product[];
  producto: ProductDetail;
  representantes: RepsResponse;
  distribuidores: Distributor[];
  paises: CountriesResponse;
  videos: Video[];
  webinarProximo: NextWebinar;
  cursos: Course[];
};

/* ---------- Productos (admin, ADR-009) ----------
   GET    /api/admin/productos?q=&cat=&status=&inventory=   -> AdminProductList   (incluye borradores y programados)
   GET    /api/admin/productos/:slug                         -> AdminProduct | 404
   POST   /api/admin/productos                               ProductSaveRequest -> 201 AdminProduct   (409 slug ocupado)
   PATCH  /api/admin/productos/:slug                         ProductSaveRequest -> AdminProduct   (el slug puede cambiar)
   POST   /api/admin/productos/:slug/duplicar                -> 201 AdminProduct   (borrador "… (copia)")
   DELETE /api/admin/productos/:slug                         -> 204
   El catálogo público (/api/productos y /api/productos/:slug) solo muestra los que cumplen isPublic(). */
/* GET, POST { nombre } y DELETE /:nombre en /api/admin/categorias -> CategoriaAdmin[] (la lista completa). */
export interface CategoriaAdmin {
  nombre: string;
  /* Productos que la tienen, como principal o adicional (incluye borradores). */
  productos: number;
}

export interface AdminProductList {
  items: AdminProduct[];
  /* Total que cumple los filtros. */
  total: number;
  /* Conteos por estado sobre todo el catálogo (para las pestañas del listado). */
  counts: { all: number; published: number; draft: number };
}

export interface ProductSaveRequest {
  name: string;
  slug: string;
  cat: string;
  categories?: string[];
  /* URL https o data URL JPG/PNG/WebP de hasta 1 MB. "" = sin imagen. */
  img: string;
  images?: string[];
  shortDesc?: string;
  desc?: string;
  inventoryStatus: InventoryStatus;
  stock?: number | null;
  sku?: string;
  status: ProductStatus;
  /* ISO 8601 o "" (al publicar sin fecha se usa la hora del servidor). */
  publishedAt?: string;
  isNew?: boolean;
  featured?: boolean;
  active?: string;
  form?: string;
  species?: string[];
  pres?: string;
  via?: string;
  reg?: string;
  indications?: string[];
  related?: string[];
}

export type ProductListStatus = "" | ProductStatus;
export type ProductListInventory = "" | InventoryStatus;

/* Filtro de fechas de los listados del administrador: "" | "7" | "30" | "anio". */
export type { DateRange };

/* ---------- Sesión de demo y reinicio ----------
   GET  /api/sesion         (mvz | admin) -> MeResponse   (401 sin rol). Las rutas del rol mvz viven bajo /api/me/*.
   POST /api/demo/reset     (público; solo existe con NODE_ENV=development y AUTH_MODE=demo, si no 404) -> { ok: true }   Restaura todos los datos semilla.
   Sesión real (Etapa 2, AUTH_MODE=supabase): /api/auth/* y PATCH /api/me/perfil, con esquemas Zod en ./auth.ts.
*/
/* GET /api/health (público). auth = AUTH_MODE de la API; la web lo compara con VITE_AUTH_MODE. */
export interface HealthResponse {
  ok: true;
  version: string;
  auth: "demo" | "supabase";
}

export interface MeResponse {
  rol: Role;
  usuario: { name: string; email: string; initials: string };
  /* Solo para el rol mvz. */
  puntos: number | null;
}

/* ---------- Cursos (público) ----------
   GET /api/cursos/:slug    -> CourseDetail | 404 (los cursos no visibles solo los ve admin)
   Los cursos publicados desde el editor también aparecen en GET /api/cursos.
*/
export interface LessonInfo {
  i: number;
  /* Número de módulo (1..n). */
  modulo: number;
  titulo: string;
  duracion: string;
  /* Fecha ISO si la lección sigue bloqueada (desbloqueo por fecha); "" si está abierta. */
  bloqueadaHasta: string;
  /* true = todavía no tiene video: "Grabación disponible próximamente" (ADR-010). No se puede completar. */
  pendiente: boolean;
  /* Video de Bunny Stream (solo en progreso del alumno inscrito o vista previa del administrador). */
  video?: { lib: string; vid: string } | null;
  /* Adjuntos de la lección (solo en progreso del alumno inscrito o vista previa). */
  adjuntos?: { nombre: string; tam: number; key: string }[];
}

export interface CourseDetail {
  course: Course;
  estado: CourseState;
  tipo: CourseKind;
  origen: "catalogo" | "editor";
  modulos: CourseModule[];
  /* null si el ajuste "resumen" está apagado o si el ajuste "login" exige sesión y no la hay. */
  temario: LessonInfo[] | null;
  instructor: string;
  descripcion: string;
  examen: { preguntas: number; aprobatoria: number; intentos: number; tiempo: number; desbloqueo: string };
  /* true si el curso tiene una plantilla de constancia publicada. */
  constancia: boolean;
  /* Ajustes globales de la academia que necesita la vista del alumno (públicos, sin los sensibles).
     enfoque: la vista del curso se muestra sin encabezado ni pie, con la barra "Salir del curso".
     marcarVisto: muestra la casilla "Lección completa" para avanzar manualmente. */
  ajustes: CourseViewSettings;
}

export type CourseViewSettings = Pick<AcademySettings, "enfoque" | "marcarVisto">;

/* ---------- Inscripciones ----------
   GET   /api/me/inscripciones                 (mvz)   -> Enrollment[]
   POST  /api/me/inscripciones                 (mvz)   MyEnrollmentRequest -> 201 Enrollment
         Curso gratuito: queda "approved". Curso con precio: queda "pending" (no hay cobro; el equipo aprueba).
         409 si ya hay una inscripción aprobada o pendiente. 404 si el curso no existe o no es visible.
   GET   /api/admin/inscripciones?curso=&estado=&q=&rango=   (admin) -> AdminEnrollmentList
   POST  /api/admin/inscripciones              (admin) AdminEnrollRequest -> 201 { inscritas: Enrollment[] }  (quedan aprobadas)
   PATCH /api/admin/inscripciones/:id          (admin) EnrollmentStateRequest -> Enrollment
   POST  /api/admin/inscripciones/lote         (admin) EnrollmentBulkRequest -> { actualizadas: number }
   Cancelar quita el acceso al contenido; las constancias emitidas se conservan.
*/
export interface MyEnrollmentRequest {
  curso: string;
}

export interface AdminEnrollment extends Enrollment {
  /* Nombre para mostrar; con cuentas reales `u` es el id de la cuenta. */
  nombre: string;
  correo: string;
  titulo: string;
  /* Fecha efectiva de baja (la más temprana entre cierre del curso y fecha manual), o null. */
  venceEfectiva?: string | null;
  /* true si el acceso ya venció por fecha de baja. */
  vencida?: boolean;
}

export interface AdminEnrollmentList {
  items: AdminEnrollment[];
  conteo: Record<EnrollmentState, number>;
}

export interface AdminEnrollRequest {
  curso: string;
  /* Correos de alumnos registrados. */
  correos: string[];
  /* Fecha de baja opcional (ISO AAAA-MM-DD) para casos aislados de inscripción manual. */
  venceEl?: string;
}

export interface EnrollmentStateRequest {
  estado: EnrollmentState;
  /* Opcional: actualiza o limpia (cadena vacía) la fecha de baja individual. */
  venceEl?: string;
}

export interface EnrollmentBulkRequest {
  ids: number[];
  estado: EnrollmentState;
}

/* Importación automática por listado Excel/CSV (K-09 + K-10). */
export interface EnrollmentImportInputRow {
  correo: string;
  nombre?: string;
  cedula?: string;
  siglas?: string;
}

export interface EnrollmentImportRequest {
  curso: string;
  venceEl?: string;
  archivo?: { nombre: string; base64: string };
  filas?: EnrollmentImportInputRow[];
  /* true = solo revisa el listado y devuelve qué pasaría con cada fila, sin crear cuentas, inscribir ni enviar correos. */
  soloValidar?: boolean;
}

export type EnrollmentImportOutcome = "creado" | "asignado" | "ya_inscrito" | "error";

export interface EnrollmentImportDetailRow {
  fila: number;
  correo: string;
  nombre: string;
  resultado: EnrollmentImportOutcome;
  motivo?: string;
  correoEnviado?: boolean;
}

export interface EnrollmentImportResult {
  curso: string;
  titulo: string;
  totalFilas: number;
  creados: number;
  existentes: number;
  omitidos: number;
  errores: number;
  correosBienvenida: number;
  proveedorCorreo: string;
  soloValidacion?: boolean;
  detalle: EnrollmentImportDetailRow[];
}

/* Registro de seguimiento de activación y recordatorios (K-12). */
export interface ActivationRecord {
  inscripcionId: number;
  u: string;
  nombre: string;
  correo: string;
  s: string;
  titulo: string;
  asignadoEn: string;
  bienvenidaEnviadaEn: string | null;
  recordatorioEnviadoEn: string | null;
  activadoEn: string | null;
}

export interface ActivationReminderResult {
  dias: number;
  revisados: number;
  enviados: number;
  yaNotificados: number;
  yaActivos: number;
  proveedorCorreo: string;
  detalle: Array<{ correo: string; nombre: string; curso: string; enviado: boolean }>;
}

/* ---------- Progreso de lecciones ----------
   GET  /api/me/cursos                           (mvz) -> MyCoursesResponse
   GET  /api/me/cursos/:slug/progreso            (mvz) -> CourseProgress   (403 sin inscripción aprobada)
   POST /api/me/cursos/:slug/lecciones/:i/avance (mvz) LessonProgressRequest -> LessonProgressResult
        El reproductor reporta el porcentaje visto; la lección se completa al llegar a 100 (+puntos de la regla "leccion").
   POST /api/me/cursos/:slug/lecciones/:i/visto (mvz) -> LessonProgressResult
        Casilla "Visto": el alumno marca la lección como completada (ADR-010, medida temporal). Solo marca; no desmarca.
   Ambas responden 409 si la lección sigue bloqueada por fecha o está pendiente de grabación (sin video).
*/
export interface LessonProgressRequest {
  /* Porcentaje visto del video, 0-100. */
  pct: number;
}

export interface LessonState extends LessonInfo {
  hecha: boolean;
  /* Porcentaje máximo reportado por el reproductor. */
  visto: number;
}

export interface CourseProgress {
  slug: string;
  lecciones: LessonState[];
  modulos: CourseModule[];
  hechas: number;
  total: number;
  /* Índice de la siguiente lección pendiente y abierta; -1 si terminó todas. */
  siguiente: number;
  /* Avance del curso incluyendo el examen final. */
  pct: number;
  examen: ExamStatus;
  constancia: CertificateSummary | null;
}

export interface LessonProgressResult {
  completada: boolean;
  /* true solo la primera vez que se completa. */
  nueva: boolean;
  puntos: number;
  progreso: CourseProgress;
}

export type ExamState = "aprobado" | "sin_intentos" | "disponible" | "en_curso" | "programado" | "bloqueado";

export interface MyCourse {
  course: Course;
  hechas: number;
  total: number;
  pct: number;
  intentosUsados: number;
  /* null = sin límite. */
  intentosMax: number | null;
  notaFinal: number | null;
  examen: ExamState;
  /* Folio de la constancia, si ya se emitió. */
  constancia: string | null;
}

export interface MyCoursesResponse {
  cursos: MyCourse[];
  /* Inscripciones pendientes del médico. */
  solicitudes: Enrollment[];
}

/* ---------- Examen final ----------
   GET  /api/me/cursos/:slug/examen              (mvz) -> ExamStatus  (nunca incluye respuestas correctas)
   POST /api/me/cursos/:slug/examen/iniciar      (mvz) -> ExamSession
        Cuenta como intento desde que se inicia. Si ya hay una sesión abierta y vigente, devuelve la misma (mismas preguntas y
        mismo vencimiento). 409 si faltan lecciones, si el examen está programado, si ya se aprobó o si no quedan intentos.
   POST /api/me/cursos/:slug/examen/intentos     (mvz) ExamSubmitRequest -> ExamResult
        El servidor califica con gradeAnswers. Las preguntas sin responder cuentan como incorrectas.
        Tiempo límite: se aceptan envíos hasta EXAM_GRACE_SECONDS después del vencimiento; después responde 409 y el
        intento queda como no aprobado con calificación 0.0. El detalle de respuestas solo viene si el ajuste global
        "ocultar" está apagado.
   POST /api/me/cursos/:slug/examen/solicitudes  (mvz) -> 201 AttemptRequest  (solo si ExamStatus.puedeSolicitar; si no, 409)
   Aprobado (ADR-006): el curso se aprueba si isPassing(finalGrade(notas, calculo), aprobatoria), con las notas de los
   intentos cerrados. "sin_intentos" también cubre el caso en que, con la regla de cálculo, ningún intento restante
   puede llevar la nota final a la aprobatoria (p. ej. "primer_intento" reprobado). Un examen sin preguntas
   calificables queda "bloqueado", nunca "disponible".
*/
export const EXAM_GRACE_SECONDS = 15;

export interface ExamStatus {
  estado: ExamState;
  /* Explicación lista para mostrar. */
  motivo: string;
  config: ExamConfig;
  preguntas: number;
  intentosUsados: number;
  intentosMax: number | null;
  intentosRestantes: number | null;
  notaFinal: number | null;
  aprobado: boolean;
  /* Fecha ISO de apertura si el examen está programado. */
  abreEl: string;
  solicitud: AttemptRequestState | null;
  /* true si está "sin_intentos", no hay solicitud pendiente y un intento adicional SÍ podría cambiar el resultado
     (con "primer_intento" reprobado nunca; ADR-006). */
  puedeSolicitar: boolean;
  sesion: ExamSession | null;
}

export interface PublicQuestion {
  /* Índice de la pregunta dentro del examen; es la clave para responder. */
  i: number;
  t: QuestionType;
  q: string;
  o: string[];
}

export interface ExamSession {
  id: string;
  intento: number;
  intentosMax: number | null;
  layout: ExamLayout;
  preguntas: PublicQuestion[];
  /* ISO 8601. */
  iniciadaEn: string;
  /* ISO 8601; null = sin tiempo límite. */
  venceEn: string | null;
}

export interface ExamSubmitRequest {
  sesion: string;
  respuestas: { i: number; v: number[] }[];
}

export interface AttemptView {
  n: number;
  nota: number;
  ok: boolean;
  /* Segundos usados. */
  t: number;
  f: string;
}

export interface AnswerDetail {
  i: number;
  q: string;
  elegidas: string[];
  correctas: string[];
  ok: boolean;
}

export interface ExamResult {
  intento: AttemptView;
  aprobatoria: number;
  notaFinal: number;
  calculo: GradeCalc;
  intentosRestantes: number | null;
  /* Constancia emitida en este envío (lecciones completas + examen aprobado). */
  constancia: CertificateSummary | null;
  puntos: number;
  detalle: AnswerDetail[] | null;
}

/* ---------- Constancias ----------
   GET /api/me/constancias            (mvz)     -> CertificateSummary[]
   GET /api/me/constancias/:folio     (mvz)     -> CertificateDocument | 404
       ?orientacion=vertical: con la plantilla vertical vigente del curso o webinar; 404 si no tiene.
   GET /api/constancias/:folio        (público) -> CertificateVerification | 404; 400 si el folio no es KI-AAAA-NNNNNN ni de Tutor
*/
export const FOLIO_RE = /^KI-\d{4}-\d{6}$/;
/* Folio de las constancias de curso migradas de WordPress: el cert_hash de Tutor, en hexadecimal (se conserva al migrar). */
export const FOLIO_TUTOR_RE = /^[a-f0-9]{8,64}$/;

/* Folio como se guarda: KI-… en mayúsculas y el de Tutor en minúsculas. Acepta lo que la persona escriba o escanee. */
export const normalizarFolio = (s: string): string => {
  const f = s.trim();
  return FOLIO_TUTOR_RE.test(f.toLowerCase()) && !/^KI-/i.test(f) ? f.toLowerCase() : f.toUpperCase();
};
export const esFolio = (s: string): boolean => FOLIO_RE.test(s) || FOLIO_TUTOR_RE.test(s);

export type CertificateSummary = Omit<Certificate, "u" | "plantilla"> & {
  /* true: el curso o webinar tiene versión vertical y se puede descargar así (?orientacion=vertical). */
  vertical?: boolean;
  /* true: el curso o webinar aún no tiene diseño de constancia. El médico ve "Constancia aún no disponible" y la API no
     abre el documento hasta que se le asigne uno (el campo no va si ya lo tiene). */
  sinDiseno?: boolean;
};

export interface CertificateDocument {
  constancia: CertificateSummary;
  plantilla: CertTemplate | null;
  /* Imagen base de la plantilla (data URL) o null para el diseño por defecto. */
  imagen: string | null;
  datos: { nombre: string; curso: string; fecha: string; folio: string };
}

export interface CertificateVerification {
  folio: string;
  titulo: string;
  tipo: CertificateKind;
  fecha: string;
  /* Nombre abreviado del titular, p. ej. "L. Méndez". null si la cuenta se borró y el titular quedó anonimizado (H-024):
     la constancia sigue siendo válida. */
  titular: string | null;
}

/* ---------- Webinars ----------
   GET  /api/webinars                        (público) -> WebinarSummary[]   (publicados; incluye "proximo")
   GET  /api/webinars/:slug                  (público) -> WebinarSummary | 404   (salvo :slug = "proximo", ver Catálogo)
   GET  /api/me/grabaciones                  (mvz)     -> WebinarGrabacion[]   Webinars anteriores: publicados, ya concluidos y
        con enlace de grabación, del más reciente al más antiguo. Solo con sesión de médico (decisión del 08/12/2026).
   GET  /api/me/webinars/:slug               (mvz)     -> MyWebinarStatus
   POST /api/me/webinars/:slug/registro      (mvz)     -> MyWebinarStatus   (idempotente). También con el webinar concluido
        (registro tardío, 23/12/2026) si tiene grabación (409 si no): la constancia se libera al ver el 85 % de la grabación,
        desde el día siguiente a las 8:00 a.m.; sin puntos.
   POST /api/me/webinars/:slug/vista         (mvz)     WebinarVistaRequest -> MyWebinarStatus   avance del reproductor
        (registro tardío). 409 si no hay registro tardío o el webinar no tiene grabación.
   POST /api/me/webinars/:slug/asistencia    (mvz)     -> MyWebinarStatus   (+puntos de la regla "webinar" y constancia la primera vez)
        Solo con AUTH_MODE=demo (asistencia simulada). Con AUTH_MODE=supabase responde 409 ASISTENCIA_NO_DISPONIBLE hasta que
        el reproductor mida los minutos vistos (decisión del 07/12/2026): no se emiten constancias ni puntos de webinar.
   GET  /api/admin/webinars                  (admin)   -> AdminWebinarList
   POST /api/admin/webinars                  (admin)   WebinarCreateRequest -> 201 AdminWebinar
        400 si slug = "proximo" (reservado); 409 si el slug ya existe (nuevos o historial).
   GET  /api/admin/webinars/:slug/asistentes (admin)   -> string[]   (webinars nuevos y filas del historial, por slug). Con sesión
        real, el nombre del perfil; nunca el id de la cuenta.
   PUT  /api/admin/webinars/:slug            (admin)   WebinarUpdateRequest -> AdminWebinar
        Mismas reglas que el alta. La fecha solo tiene que ser futura si cambió. La dirección no cambia si ya hay registrados
        (409): los enlaces que ya se compartieron dejarían de servir. flyer: omitido = se conserva; null = se quita.
   PATCH /api/admin/webinars/:slug/publicado (admin)   { publicado } -> AdminWebinar
   DELETE /api/admin/webinars/:slug          (admin)   -> 204 | 409 si ya hay médicos registrados (despublícalo en su lugar)
   GET  /api/admin/webinars/:slug/registrados (admin)  -> string[]   nombre del perfil de cada registrado; nunca el id

   Con sesión real y base de datos (AUTH_MODE=supabase + DATABASE_URL) los webinars y registros viven en Supabase
   (20261209000000_webinars.sql) y el flyer en Storage; no hay webinar ni historial de ejemplo. "proximo" es un alias del
   siguiente webinar publicado que no ha terminado. Con AUTH_MODE=demo todo sigue en memoria (ADR-003).
*/

/* Estado de un webinar a partir de su horario. "borrador" = no publicado, sin importar la fecha. */
export type EstadoWebinar = "borrador" | "programado" | "en_vivo" | "concluido";
export const estadoWebinar = (w: { inicio: string; duracion: number; publicado: boolean }, ahora: number = Date.now()): EstadoWebinar => {
  if (!w.publicado) return "borrador";
  const t0 = Date.parse(w.inicio);
  if (ahora < t0) return "programado";
  return ahora < t0 + w.duracion * 60_000 ? "en_vivo" : "concluido";
};
export interface MyWebinarStatus {
  slug: string;
  registrado: boolean;
  asistio: boolean;
  /* Enlace de YouTube (modo respaldo), solo para médicos con sesión. */
  youtube: string | null;
  /* Puntos sumados en esta llamada. */
  puntos: number;
  constancia: CertificateSummary | null;
  /* true si esta API registra asistencia (POST .../asistencia). false con sesión real mientras no exista la medición. */
  asistenciaDisponible: boolean;
  /* Liga de la transmisión en vivo (Facebook Live), solo para quien está registrado. */
  transmision?: string | null;
  /* ISO 8601: desde cuándo se descarga la constancia del webinar (día siguiente, 8:00 a.m. del centro de México). */
  constanciaDesde?: string | null;
  /* Registro tardío (con el webinar ya concluido): la constancia exige ver el VISTA_MINIMA_WEBINAR % de la grabación. */
  tardio?: boolean;
  /* Avance de la grabación medido por el reproductor. Solo en el registro tardío; null si aún no hay avisos. */
  vista?: WebinarVista | null;
}

/* Respuesta 409 de POST /api/me/webinars/:slug/asistencia con AUTH_MODE=supabase. */
export const ASISTENCIA_NO_DISPONIBLE = "La asistencia en vivo todavía no se mide en esta versión. Tu registro al webinar sigue activo.";

export interface WebinarCreateRequest {
  titulo: string;
  tituloEn: string;
  subtitulo?: string;
  subtituloEn?: string;
  descripcion?: string;
  descripcionEn?: string;
  grado: string;
  ponente: string;
  /* AAAA-MM-DD */
  fecha: string;
  /* HH:MM, centro de México. */
  hora: string;
  duracion: 60 | 90 | 120;
  umbral: number;
  slug: string;
  modo: WebinarMode;
  youtube?: string;
  /* Liga de Zoom, obligatoria en modo zoom (https://…zoom.us/j/…). */
  zoom?: string;
  /* Liga de Facebook Live, obligatoria en modo facebook (https://www.facebook.com/…). */
  facebook?: string;
  publicado: boolean;
  /* Data URL JPG, PNG o WebP de hasta 2 MB. */
  flyer?: string | null;
  /* Enlace de YouTube de la grabación. Con él, el webinar pasa a Grabaciones de la Academia al concluir. */
  grabacion?: string;
  /* "grabacion": alta de un webinar que ya pasó, solo con su video (fecha pasada y grabación obligatoria; no lleva
     transmisión ni registro). Sin valor: "evento". */
  tipo?: TipoWebinar;
  /* Categoría o especialidad y especie, para los filtros de las grabaciones (K-20). */
  categoria?: string;
  especie?: EspecieWebinar | null;
}

export type TipoWebinar = "evento" | "grabacion";

/* Webinar anterior con su video (Grabaciones de la Academia). video = id de YouTube. */
export interface WebinarGrabacion extends WebinarSummary {
  video: string;
}

/* Registrado de un webinar con sus datos de contacto, para la exportación del administrador (K-22). null = sin dato. */
export interface WebinarRegistradoDatos {
  nombre: string;
  correo: string | null;
  telefono: string | null;
  pais: string | null;
}

export interface AdminWebinar extends WebinarSummary {
  /* Datos para el ponente (Zoom -> transmisión personalizada). Solo los ve el equipo. */
  servidor: string;
  clave: string;
  youtube: string;
  /* Enlace de YouTube de la grabación; vacío = sin grabación (no aparece en Grabaciones). */
  grabacion: string;
  /* Liga de la reunión de Zoom (modo zoom). Privada: solo el admin; nunca en rutas públicas. */
  zoom: string;
  /* Liga de la transmisión en Facebook Live (modo facebook). La ve el admin y los médicos registrados. */
  facebook: string;
  /* URL completa de la landing. */
  landing: string;
  estado: EstadoWebinar;
  registrados: number;
  /* null mientras no se mida la asistencia (sesión real). */
  asistentes: number | null;
}

/* PUT /api/admin/webinars/:slug. flyer: undefined = se conserva; null = se quita; data URL = se reemplaza. */
export type WebinarUpdateRequest = WebinarCreateRequest;

export interface WebinarHistoryRow {
  /* Slug estable (el del próximo webinar es "proximo"; los de ejemplo vienen en los datos semilla). */
  slug: string;
  titulo: string;
  fecha: string;
  estado: "Próximo" | "Concluido";
  registrados: number;
  asistentes: number | null;
}

export interface AdminWebinarList {
  nuevos: AdminWebinar[];
  historial: WebinarHistoryRow[];
  /* false si la transmisión por Cloudflare Stream no está conectada: el alta solo acepta YouTube. */
  cloudflare: boolean;
  /* Inicio de la dirección de las landings, p. ej. "https://kiron-plataforma.vercel.app/webinar/". */
  landingBase: string;
}

/* ---------- Club MVZ ----------
   GET    /api/club/reglas                 (público) -> ClubRule[]
   GET    /api/club/premios                (público) -> ClubReward[]
   GET    /api/me/puntos                   (mvz)     -> PointsBalance
   POST   /api/me/canjes                   (mvz)     RedeemRequest -> 201 RedeemResult   (409 sin puntos suficientes o ya canjeado)
   PUT    /api/admin/club/reglas/:id       (admin)   RuleUpdateRequest -> ClubRule
   POST   /api/admin/club/premios          (admin)   RewardCreateRequest -> 201 ClubReward
   PATCH  /api/admin/club/premios/:id      (admin)   RewardUpdateRequest -> ClubReward
   DELETE /api/admin/club/premios/:id      (admin)   -> 204
*/
export interface PointsMovement {
  f: string;
  concepto: string;
  puntos: number;
}

export interface PointsBalance {
  saldo: number;
  canjeados: string[];
  movimientos: PointsMovement[];
}

export interface RedeemRequest {
  premio: string;
}

export interface RedeemResult {
  saldo: number;
  premio: ClubReward;
  /* Inscripción creada si el premio es un curso. */
  inscripcion: Enrollment | null;
}

export interface RuleUpdateRequest {
  puntos: number;
}

export interface RewardCreateRequest {
  nombre: string;
  puntos: number;
  descripcion?: string;
  icono?: string;
  imagen?: string | null;
  venceEl?: string;
  activo?: boolean;
  cursoSlug?: string;
  enlace?: string;
}

export interface RewardUpdateRequest {
  nombre?: string;
  puntos?: number;
  descripcion?: string;
  icono?: string;
  imagen?: string | null;
  venceEl?: string;
  activo?: boolean;
  cursoSlug?: string;
  enlace?: string;
}

/* ---------- Médicos ----------
   GET  /api/admin/medicos/verificaciones               (admin) -> CedulaVerification[]
   POST /api/admin/medicos/verificaciones/:id/aprobar   (admin) -> CedulaVerification   (+puntos de la regla "cedula"; 409 si ya)
*/
export type CedulaList = CedulaVerification[];

/* ---------- Páginas ----------
   GET   /api/admin/paginas               (admin) -> SitePage[]
   POST  /api/admin/paginas               (admin) PageCreateRequest -> 201 SitePage (borrador)
   PATCH /api/admin/paginas/:id           (admin) PageUpdateRequest -> SitePage
   POST  /api/admin/paginas/:id/publicar  (admin) -> SitePage
*/
export type PageList = SitePage[];

export interface PageCreateRequest {
  titulo: string;
  url: string;
  bloques?: string[];
}

export interface PageUpdateRequest {
  titulo?: string;
  url?: string;
  bloques?: string[];
  seo?: { titulo: string; descripcion: string; idioma: Lang };
}

/* ---------- Administración de cursos ----------
   GET   /api/admin/cursos?estado=&cat=&q=&rango=  (admin) -> AdminCourseList  (catálogo + editor)
   PATCH /api/admin/cursos/:slug                    (admin) CourseStateRequest -> AdminCourseRow
   POST  /api/admin/cursos/lote                     (admin) CourseBulkRequest -> { actualizados, omitidos }
         Los cursos del editor con pendientes no se publican (cuentan en "omitidos").
   GET   /api/admin/cursos/:slug/vista              (admin) -> CourseDetail con temario (403 si el ajuste adminSinInsc está apagado)
   GET   /api/admin/cursos/:slug/examen             (admin) -> ExamConfig
   PUT   /api/admin/cursos/:slug/examen             (admin) ExamConfig -> ExamConfig   (aplica desde el siguiente intento)
*/
export type CourseStateFilter = CourseState | "todos";

export interface AdminCourseRow {
  /* "s:<slug>" catálogo, "n:<id>" editor. */
  key: string;
  slug: string;
  titulo: string;
  autor: string;
  tipo?: CourseKind;
  cat: string;
  temas: number;
  lecciones: number;
  regular: number;
  oferta: number;
  fecha: string;
  estado: CourseState;
  /* Fecha ISO de publicación programada. */
  fechaProg: string;
  nuevo: boolean;
  img?: string | null;
}

export interface AdminCourseList {
  items: AdminCourseRow[];
  conteo: Record<CourseStateFilter, number>;
}

export interface CourseStateRequest {
  estado: CourseState;
  /* AAAA-MM-DD, obligatoria y futura si estado = "programado". */
  fecha?: string;
}

export interface CourseBulkRequest {
  claves: string[];
  estado: CourseState;
}

/* ---------- Academia (admin) ----------
   GET   /api/admin/academia/ajustes                         -> AcademySettings
   PATCH /api/admin/academia/ajustes                         SettingsUpdateRequest -> AcademySettings
   GET   /api/admin/academia/examenes                        -> ExamConfigRow[]
   GET   /api/admin/academia/solicitudes                     -> AttemptRequestRow[]
   POST  /api/admin/academia/solicitudes/:id                 { accion: "autorizar" | "rechazar" } -> AttemptRequestRow
   GET   /api/admin/academia/intentos?curso=&q=&rango=       -> AttemptRow[]
   GET   /api/admin/academia/intentos/:id                    -> AttemptDetail  (detalle con respuestas: solo administración)
   GET   /api/admin/academia/calificaciones?curso=           -> GradebookRow[]
   GET   /api/admin/academia/calificaciones/historial?alumno=&curso= -> HistoryEvent[]
   GET   /api/admin/academia/alumnos?curso=&rango=&orden=&q= -> StudentRow[]
   GET   /api/admin/academia/alumnos/detalle?correo=         -> StudentDetail
   GET   /api/admin/academia/banco                           -> BankQuestion[]
   POST  /api/admin/academia/banco                           BankQuestionCreateRequest -> 201 BankQuestion
   GET   /api/admin/academia/automatizaciones                -> Automation[]
   PATCH /api/admin/academia/automatizaciones/:id            AutomationUpdateRequest -> Automation
   GET   /api/admin/academia/reportes                        -> AcademyReport
   GET   /api/admin/academia/reportes/:tipo                  -> text/csv con BOM (tipo: ReportKind)
   GET   /api/admin/tablero                                  -> Dashboard (cifras reales; ?formato=csv las exporta)
*/
export type SettingsUpdateRequest = Partial<AcademySettings>;

export interface ExamConfigRow {
  slug: string;
  titulo: string;
  config: ExamConfig;
}

export interface AttemptRequestRow extends AttemptRequest {
  /* Nombre para mostrar; con cuentas reales `u` es el id de la cuenta. */
  nombre: string;
  titulo: string;
}

export interface AttemptRow {
  id: number;
  u: string;
  /* Nombre para mostrar; con cuentas reales `u` es el id de la cuenta. */
  nombre: string;
  s: string;
  titulo: string;
  n: number;
  f: string;
  nota: number;
  ok: boolean;
  t: number;
  /* true si el intento se registró en la nueva academia y tiene respuestas guardadas. */
  conDetalle: boolean;
  /* true si el alumno ya tiene la constancia del curso: sus intentos no se pueden borrar. */
  conConstancia?: boolean;
}

export interface AttemptDetail extends AttemptRow {
  respuestas: AnswerDetail[];
}

export type GradebookState = "Aprobado" | "Inactivo" | "Sin intentos" | "En curso";

export interface GradebookRow {
  u: string;
  /* Nombre para mostrar; con cuentas reales `u` es el id de la cuenta. */
  nombre: string;
  correo: string;
  s: string;
  titulo: string;
  avance: number;
  nota: number | null;
  intentosUsados: number;
  intentosMax: number | null;
  ultimoAcceso: string;
  estado: GradebookState;
}

/* GET /api/admin/academia/reportes/aprobados?curso= : datos del reporte en PDF para supervisión. */
export interface ReporteAprobados {
  /* DD/MM/AAAA */
  generado: string;
  /* Título del curso filtrado; null = todos. */
  curso: string | null;
  inscritos: number;
  aprobados: number;
  /* Promedio de las calificaciones finales de los aprobados. */
  promedio: number | null;
  porCurso: { slug: string; titulo: string; inscritos: number; aprobados: number; promedio: number | null }[];
  alumnos: {
    nombre: string;
    correo: string;
    curso: string;
    nota: number;
    /* Mínima aprobatoria, de 0 a 10. */
    minima: number;
    intentos: number;
    /* Fecha del intento con el que aprobó. */
    fecha: string | null;
    /* Folio del certificado; null = todavía no se emite. */
    folio: string | null;
  }[];
}

export interface HistoryEvent {
  icono: string;
  texto: string;
}

export interface StudentRow extends Student {
  cursos: number;
}

export type StudentOrder = "recientes" | "nombre" | "cursos";

/* Intento del examen final dentro del detalle del alumno. */
export interface StudentAttempt {
  id: number;
  n: number;
  /* Fecha DD/MM/AAAA. */
  f: string;
  nota: number;
  ok: boolean;
  enCurso: boolean;
}

/* Un curso del alumno en su detalle. Distingue acceso vigente hoy de histórico (vencido o desactivado), conservando constancias y notas. */
export type InactiveAccessReason = "vencido" | "cancelado" | "pendiente";

export interface StudentCourse {
  inscripcionId: number;
  s: string;
  titulo: string;
  inscripcion: EnrollmentState;
  /* true si hoy tiene acceso activo al curso (aprobada y no vencida). */
  accesoActivo: boolean;
  /* Fecha efectiva de baja (ISO AAAA-MM-DD), o null si no tiene fecha de cierre. */
  venceEl: string | null;
  /* Motivo por el que ya no tiene acceso activo, o null si está vigente. */
  motivoInactivo: InactiveAccessReason | null;
  /* Fecha de la inscripción DD/MM/AAAA. */
  inscrito: string;
  avance: number | null;
  nota: number | null;
  estado: GradebookState | null;
  intentosMax: number | null;
  ultimoAcceso: string | null;
  /* Folio del certificado emitido, si existe. */
  folio: string | null;
  intentos: StudentAttempt[];
}

export interface StudentDetail extends Student {
  cursos: StudentCourse[];
}

export interface BankQuestionCreateRequest {
  texto: string;
  tipo: EditorQuestionType;
  tema: string;
}

export type BankList = BankQuestion[];

export interface AutomationUpdateRequest {
  activa?: boolean;
  correo?: boolean;
  panel?: boolean;
  dias?: number;
}

export type AutomationList = Automation[];

export interface CourseReportRow {
  slug: string;
  titulo: string;
  inscritas: number;
  terminaron: number;
  tasa: number;
  promedio: number | null;
  constancias: number;
}

export interface InstructorReportRow {
  instructor: string;
  cursos: number;
  inscritas: number;
  terminaron: number;
  tasa: number;
  promedio: number | null;
  constancias: number;
}

export interface AcademyReport {
  kpis: {
    tasaFinalizacion: number;
    calificacionPromedio: number | null;
    activos: number;
    inactivos: number;
    constancias: number;
  };
  /* Inscripciones registradas por mes del año seleccionado (o en curso). mes = "01".."12". */
  inscripcionesPorMes: { mes: string; total: number }[];
  promedioPorExamen: { slug: string; titulo: string; intentos: number; promedio: number }[];
  porCurso: CourseReportRow[];
  /* Resumen agrupado por instructor (K-43). */
  porInstructor?: InstructorReportRow[];
}

export type ReportKind = "alumno" | "curso" | "instructor" | "avance" | "inactividad";

/* Tablero con cifras reales (decisión del 11/12/2026): de Supabase con sesión real; del demo en memoria sin ella. */
export interface ContadorTablero {
  total: number;
  /* Altas del mes en curso y del mes anterior (para la tendencia). */
  mes: number;
  mesAnterior: number;
}

export interface Dashboard {
  /* true = datos del demo (memoria de la API); false = Supabase. */
  ejemplo: boolean;
  /* Fecha de corte DD/MM/AAAA, hora del centro de México. */
  corte: string;
  medicos: ContadorTablero;
  inscripciones: ContadorTablero;
  registrosWebinars: ContadorTablero;
  constancias: ContadorTablero;
  /* Últimos 6 meses, del más antiguo al actual. mes = "AAAA-MM". */
  porMes: { mes: string; registros: number; inscripciones: number; constancias: number }[];
  /* Webinars publicados por venir o en vivo, los 3 más cercanos. */
  proximosWebinars: { slug: string; titulo: string; fecha: string; hora: string; registrados: number; enVivo: boolean }[];
  /* Cursos con más inscripciones aprobadas (hasta 5). */
  topCursos: { slug: string; titulo: string; inscritos: number }[];
  /* Lo que espera una acción del equipo. perfilesIncompletos: null en el demo. */
  pendientes: { inscripciones: number; perfilesIncompletos: number | null };
  cedulasPendientes: number;
  inscripcionesPendientes: number;
}

/* ---------- Plantillas de constancia (admin) ----------
   GET    /api/admin/academia/plantillas              -> CertTemplateSummary[]
   POST   /api/admin/academia/plantillas              { nombre? } -> 201 CertTemplateSummary (borrador)
   GET    /api/admin/academia/plantillas/:id          -> CertTemplateDetail
   PATCH  /api/admin/academia/plantillas/:id          CertTemplateUpdateRequest -> CertTemplateSummary
          Asociar un curso lo quita de las demás plantillas: cada curso usa una sola plantilla.
   PUT    /api/admin/academia/plantillas/:id/imagen   { imagen } (data URL JPG o PNG, hasta 3 MB) -> CertTemplateSummary
   DELETE /api/admin/academia/plantillas/:id/imagen   -> CertTemplateSummary
   Las constancias ya emitidas no cambian: los cambios aplican a las nuevas.
*/
export interface CertTemplateSummary extends CertTemplate {
  tieneImagen: boolean;
}

export interface CertTemplateDetail extends CertTemplate {
  imagen: string | null;
}

export interface CertTemplateUpdateRequest {
  nombre?: string;
  estado?: CertTemplate["estado"];
  /* Al cambiarla, si las posiciones siguen en los valores por defecto, se acomodan a la nueva orientación. */
  orientacion?: CertOrientation;
  cursos?: string[];
  vars?: Partial<Record<CertVarKey, Partial<CertVar>>>;
}

/* ---------- Editor de cursos nuevos (admin) ----------
   GET    /api/admin/editor/cursos                                   -> EditorCourse[]
   POST   /api/admin/editor/cursos                                   EditorCourseCreateRequest -> 201 EditorCourseDetail (borrador)
   GET    /api/admin/editor/cursos/:id                               -> EditorCourseDetail
   PATCH  /api/admin/editor/cursos/:id                               EditorCourseUpdateRequest -> EditorCourseDetail
          Si se pide "publicado" o "programado" y hay pendientes, se guardan los datos y el curso queda en borrador.
   POST   /api/admin/editor/cursos/:id/publicar                      -> EditorCourseDetail | 409 { error, pendientes }
   POST   /api/admin/editor/cursos/:id/modulos                       { nombre? } -> 201 EditorCourseDetail
   PATCH  /api/admin/editor/cursos/:id/modulos/:mi                   { nombre } -> EditorCourseDetail
   DELETE /api/admin/editor/cursos/:id/modulos/:mi                   -> EditorCourseDetail
          Borra el módulo con sus lecciones. 409 si el curso se queda sin lecciones o sin módulos, o si el módulo
          tiene lecciones y el curso ya tiene alumnos con avance.
   POST   /api/admin/editor/cursos/:id/modulos/:mi/lecciones         { titulo? } -> 201 EditorCourseDetail
   PATCH  /api/admin/editor/cursos/:id/modulos/:mi/lecciones/:li     EditorLessonUpdateRequest -> EditorCourseDetail
   DELETE /api/admin/editor/cursos/:id/modulos/:mi/lecciones/:li     -> EditorCourseDetail
   POST   /api/admin/editor/cursos/:id/modulos/:mi/lecciones/:li/mover       { dir: -1 | 1 } -> EditorCourseDetail
   POST   /api/admin/editor/cursos/:id/modulos/:mi/lecciones/:li/adjuntos    { nombre, tam } -> 201 EditorCourseDetail
   DELETE /api/admin/editor/cursos/:id/modulos/:mi/lecciones/:li/adjuntos/:k -> EditorCourseDetail
   PATCH  /api/admin/editor/cursos/:id/examen                        EditorExamUpdateRequest -> EditorCourseDetail
   POST   /api/admin/editor/cursos/:id/examen/preguntas              { tipo } -> 201 EditorCourseDetail
   PUT    /api/admin/editor/cursos/:id/examen/preguntas/:qi          EditorQuestion -> EditorCourseDetail
   DELETE /api/admin/editor/cursos/:id/examen/preguntas/:qi          -> EditorCourseDetail
   POST   /api/admin/editor/cursos/:id/examen/banco                  { ids } -> EditorCourseDetail
   POST   /api/admin/editor/cursos/:id/examen/importar               ExamExport -> EditorCourseDetail
   GET    /api/admin/editor/cursos/:id/examen/exportar               -> ExamExport
   Índices posicionales (el avance guarda índices de lección y los intentos, índices de pregunta):
   - Con alumnos con avance: 409 al borrar o mover lecciones existentes, al borrar un módulo con lecciones y al
     agregar una lección en un módulo anterior al último con lecciones. Agregar al final sí se permite.
   - Con intentos (abiertos o cerrados) del examen: 409 al borrar preguntas o al cambiar una pregunta entre tipo
     calificable (om, rm, vf) y no calificable (rel, ab). Agregar preguntas al final sí se permite.
*/
export interface EditorCourseDetail {
  curso: EditorCourse;
  pendientes: string[];
}

export interface EditorCourseCreateRequest {
  titulo: string;
  tituloEn: string;
  tipo: CourseKind;
  categoria: string;
  instructor: string;
  nivel: string;
  precioRegular: number;
  precio: number;
  modulos: { nombre: string; lecciones: number }[];
  /* Data URL JPG, PNG o WebP de hasta 2 MB. */
  portada?: string | null;
}

export interface EditorCourseUpdateRequest {
  titulo?: string;
  tituloEn?: string;
  descripcion?: string;
  tipo?: CourseKind;
  categoria?: string;
  nivel?: string;
  instructor?: string;
  precioRegular?: number;
  precio?: number;
  estado?: CourseState;
  fechaProg?: string;
  fechaBaja?: string;
  portada?: string | null;
}

export interface EditorLessonUpdateRequest {
  titulo?: string;
  /* URL de embed de Bunny o "librería/ID". */
  video?: string;
  dur?: string;
  desbloqueo?: string;
}

export type EditorExamUpdateRequest = Partial<ExamConfig> & { titulo?: string };

export interface ExamExport {
  formato: "kiron-examen";
  version: 1;
  titulo: string;
  ajustes: ExamConfig;
  preguntas: EditorQuestion[];
}
