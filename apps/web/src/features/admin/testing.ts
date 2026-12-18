/* Datos con la forma del contrato y un mock de la API con estado para los tests del administrador.
   Usa mockFetch() de test/utils; cada ruta puede ser un valor fijo o una función (método, cuerpo) -> respuesta. */
import {
  editorIssues,
  EXAM_DEFAULTS,
  type AcademySettings,
  type AdminCourseList,
  type AdminEnrollmentList,
  type AttemptRequestRow,
  type CedulaVerification,
  type ClubReward,
  type ClubRule,
  type Dashboard,
  type EditorCourse,
  type EditorCourseCreateRequest,
  type EditorCourseDetail,
  type EditorQuestion,
} from "@kiron/shared";
import { CATALOG } from "../../test/fixtures";
import { mockFetch, type FetchCall } from "../../test/utils";

export type Handler = (method: string, body: unknown) => unknown;

export function mockAdmin(defs: Record<string, Handler | unknown>): FetchCall[] {
  const routes: Record<string, unknown> = { ...CATALOG };
  let calls: FetchCall[] = [];
  for (const [path, def] of Object.entries(defs)) {
    if (typeof def !== "function") {
      routes[path] = def;
      continue;
    }
    Object.defineProperty(routes, path, {
      enumerable: true,
      get: () => {
        const c = calls[calls.length - 1];
        const body = c?.init?.body ? (JSON.parse(String(c.init.body)) as unknown) : undefined;
        return (def as Handler)(c?.init?.method ?? "GET", body);
      },
    });
  }
  calls = mockFetch(routes);
  return calls;
}

/* Cuerpos enviados con un método a una ruta exacta. */
export const sent = (calls: FetchCall[], method: string, path: string) =>
  calls.filter((c) => (c.init?.method ?? "GET") === method && c.url === path).map((c) => (c.init?.body ? (JSON.parse(String(c.init.body)) as unknown) : undefined));

export const DASHBOARD: Dashboard = {
  ejemplo: true,
  corte: "11/12/2026",
  medicos: { total: 412, mes: 18, mesAnterior: 12 },
  inscripciones: { total: 186, mes: 9, mesAnterior: 12 },
  registrosWebinars: { total: 1342, mes: 140, mesAnterior: 0 },
  constancias: { total: 214, mes: 0, mesAnterior: 0 },
  porMes: [
    { mes: "2026-07", registros: 120, inscripciones: 20, constancias: 30 },
    { mes: "2026-08", registros: 150, inscripciones: 25, constancias: 28 },
    { mes: "2026-09", registros: 180, inscripciones: 22, constancias: 35 },
    { mes: "2026-10", registros: 210, inscripciones: 30, constancias: 40 },
    { mes: "2026-11", registros: 0, inscripciones: 12, constancias: 38 },
    { mes: "2026-12", registros: 140, inscripciones: 9, constancias: 0 },
  ],
  proximosWebinars: [{ slug: "otitis", titulo: "Otitis externa", fecha: "20/12/2026", hora: "20:00", registrados: 87, enVivo: false }],
  topCursos: [{ slug: "oftalmologia", titulo: "Oftalmología", inscritos: 40 }],
  pendientes: { inscripciones: 1, perfilesIncompletos: null },
  cedulasPendientes: 1,
  inscripcionesPendientes: 1,
};

export const verifs = (): CedulaVerification[] => [
  { id: 1, nombre: "Dr. Andrés Salinas", cedula: "1234•••", verificado: false },
  { id: 2, nombre: "MVZ Paola Ruiz", cedula: "9876•••", verificado: true },
];

export const COURSE_LIST: AdminCourseList = {
  items: [
    { key: "s:oftalmologia", slug: "oftalmologia", titulo: "Bloque 1 · Oftalmología y otitis", autor: "", cat: "Diplomado Integral", temas: 4, lecciones: 31, regular: 4999, oferta: 2999, fecha: "01/03/2026", estado: "publicado", fechaProg: "", nuevo: false },
    { key: "s:odontologia", slug: "odontologia", titulo: "Temas selectos de odontología", autor: "", cat: "Odontología", temas: 4, lecciones: 16, regular: 0, oferta: 0, fecha: "01/04/2026", estado: "publicado", fechaProg: "", nuevo: false },
  ],
  conteo: { todos: 2, publicado: 2, borrador: 0, programado: 0, privado: 0, papelera: 0 },
};

export const enrollments = (): AdminEnrollmentList => ({
  items: [
    { id: 7, u: "Dr. Andrés Salinas", nombre: "Dr. Andrés Salinas", s: "oftalmologia", st: "pending", f: "10/11/2026", por: "Solicitud del médico", correo: "andres.salinas@correo-ejemplo.mx", titulo: "Bloque 1 · Oftalmología y otitis" },
    { id: 8, u: "MVZ Paola Ruiz", nombre: "MVZ Paola Ruiz", s: "odontologia", st: "approved", f: "02/11/2026", por: "Equipo Kirón", correo: "paola.ruiz@correo-ejemplo.mx", titulo: "Temas selectos de odontología" },
  ],
  conteo: { approved: 1, pending: 1, cancelled: 0 },
});

export const requests = (): AttemptRequestRow[] => [{ id: 3, u: "Dr. Andrés Salinas", nombre: "Dr. Andrés Salinas", s: "oftalmologia", estado: "pendiente", f: "10/11/2026", titulo: "Bloque 1 · Oftalmología y otitis" }];

export const SETTINGS: AcademySettings = { enfoque: false, resumen: true, adminSinInsc: true, login: false, expira: false, pct: 100, ocultar: true, marcarVisto: true };

export const RULES: ClubRule[] = [
  { id: "cedula", nombre: "Cédula verificada", puntos: 200, frecuencia: "Una vez" },
  { id: "leccion", nombre: "Lección completada", puntos: 20, frecuencia: "Por lección" },
];

export const rewards = (): ClubReward[] => [{ id: "kit-clinico", nombre: "Kit clínico de muestras", puntos: 1500, icono: "gift" }];

/* Mini servidor del editor: crear, editar lección, agregar y guardar preguntas, publicar. */
export function editorServer(id = "abc123") {
  let c: EditorCourse | null = null;
  const detail = (): EditorCourseDetail => ({ curso: c!, pendientes: editorIssues(c!) });
  const blank = (tipo: EditorQuestion["tipo"]): EditorQuestion => ({
    tipo,
    texto: "",
    puntos: 1,
    requerida: true,
    mezclar: false,
    explicacion: "",
    opciones: tipo === "om" || tipo === "rm" ? ["", "", "", ""] : [],
    correctas: tipo === "om" || tipo === "vf" ? [0] : [],
    pares: [],
    modelo: "",
  });
  const base = `/api/admin/editor/cursos/${id}`;
  const routes: Record<string, Handler> = {
    "/api/admin/editor/cursos": (_m, b) => {
      const r = b as EditorCourseCreateRequest;
      c = {
        id,
        slug: "curso-nuevo",
        titulo: r.titulo,
        tituloEn: r.tituloEn,
        tipo: r.tipo,
        categoria: r.categoria,
        instructor: r.instructor,
        nivel: r.nivel,
        precioRegular: r.precioRegular,
        precio: r.precio,
        estado: "borrador",
        fecha: "26/11/2026",
        fechaProg: "",
        descripcion: "",
        portada: null,
        modulos: r.modulos.map((m) => ({ nombre: m.nombre, lecciones: Array.from({ length: m.lecciones }, (_, k) => ({ titulo: `Lección ${k + 1}`, video: { lib: "", vid: "" }, dur: "", adjuntos: [], desbloqueo: "" })) })),
        examen: { ...EXAM_DEFAULTS, habilitado: false, titulo: "Examen final", preguntas: [] },
      };
      return detail();
    },
    [`${base}/examen`]: (_m, b) => {
      Object.assign(c!.examen, b);
      return detail();
    },
    [base]: () => detail(),
    [`${base}/modulos/0/lecciones/0`]: (_m, b) => {
      const x = b as { video?: string; dur?: string; titulo?: string };
      const l = c!.modulos[0]!.lecciones[0]!;
      if (x.video) {
        const m = /(\d+)\/([0-9a-f-]{36})/.exec(x.video);
        if (m) l.video = { lib: m[1]!, vid: m[2]! };
      }
      if (x.dur !== undefined) l.dur = x.dur;
      if (x.titulo) l.titulo = x.titulo;
      return detail();
    },
    [`${base}/examen/preguntas`]: (_m, b) => {
      c!.examen.preguntas.push(blank((b as { tipo: EditorQuestion["tipo"] }).tipo));
      return detail();
    },
    [`${base}/examen/preguntas/0`]: (_m, b) => {
      c!.examen.preguntas[0] = b as EditorQuestion;
      return detail();
    },
    [`${base}/publicar`]: () => {
      c!.estado = "publicado";
      return detail();
    },
  };
  return { routes, get: () => c };
}
