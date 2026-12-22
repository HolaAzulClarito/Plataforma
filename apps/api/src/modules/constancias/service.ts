/* Constancias: registros propios con folio. No cambian aunque cambie la plantilla o el curso deje de publicarse.
   Dos fuentes con el mismo contrato:
   - Memoria (AUTH_MODE=demo, ADR-003): las del demo y las que emite la academia simulada.
   - Supabase (sesión real + DATABASE_URL): public.constancias. Por ahora solo se emiten las de webinar: toda cuenta
     registrada recibe la suya, haya visto la transmisión o no (decisión del 08/12/2026), desde el día siguiente al
     webinar a las 8:00 a.m. del centro de México (aclaración del 09/12/2026). Se emiten al
     consultarlas (panel, landing), con public.emitir_constancias_webinar. Las de cursos con sesión real llegan cuando la
     academia guarde su avance en la base. */
import { grupoDeTipo, nombreParaConstancia, type Certificate, type OrientacionDiseno, type CertificateDocument, type CertificateKind, type CertificateSummary, type CertificateVerification, type CertTemplate } from "@kiron/shared";
import { env, type Env } from "../../env";
import { db } from "../../store";
import { hoyMx, now } from "../../lib/clock";
import { conflict, notFound } from "../../lib/http";
import { perfilDeCuenta } from "../../lib/session";
import { esCuentaId } from "../../lib/usuario";
import * as repo from "./repository";
import * as adminRepo from "./admin-repository";
import { academiaPersistente, emitirConstanciaCursoBase } from "../academia/persistencia";
import type { FilaConstancia, FilaPlantilla } from "./repository";
import type { AlmacenDisenos } from "./disenos-storage";

type Marca = Env["MARCA"];

/* persistente: usar Supabase (sesión real con base de datos). Se evalúa en cada petición. */
export interface OpcionesConstancias {
  persistente?: () => boolean;
  marca?: Marca;
  /* URL pública del bucket "constancias" (diseños originales). Por omisión, la de SUPABASE_URL; null = sin Storage. */
  disenos?: string | null;
  /* Storage de los diseños que sube el administrador. Por omisión, el bucket "constancias" de Supabase; en pruebas, uno
     en memoria; null = sin Storage. */
  almacenDisenos?: AlmacenDisenos | null;
}
export const usarBase = (o: OpcionesConstancias): boolean => o.persistente?.() ?? false;
export const marcaDe = (o: OpcionesConstancias): Marca => o.marca ?? env.MARCA;
const filaASummary = (f: FilaConstancia): CertificateSummary => ({
  folio: f.folio,
  tipo: f.tipo,
  ref: f.ref,
  titulo: f.titulo,
  fecha: f.fecha,
  origen: f.origen,
  ...(f.plantilla ? {} : { sinDiseno: true }),
});
/* Nombre del perfil del titular en la marca de la constancia; null si no tiene o la cuenta se borró (H-024). */
const nombreDeFila = async (f: FilaConstancia, o: OpcionesConstancias): Promise<string | null> =>
  f.cuenta_id ? ((await perfilDeCuenta(f.cuenta_id, (f.marca as Marca | null) ?? marcaDe(o)))?.nombre ?? null) : null;

export const baseDisenos = (o: OpcionesConstancias): string | null =>
  o.disenos !== undefined ? o.disenos : env.SUPABASE_URL ? `${env.SUPABASE_URL.replace(/\/$/, "")}/storage/v1/object/public/constancias` : null;

/* Diseño original (WordPress) como plantilla de la hoja: imagen de fondo y solo el nombre encima, en su espacio. El curso,
   la fecha y los ponentes ya vienen impresos en el diseño. */
export const plantillaOriginal = (p: FilaPlantilla): CertTemplate => {
  const off = { x: 50, y: 50, size: 12, on: false };
  return {
    id: p.clave,
    nombre: p.nombre,
    estado: "published",
    orientacion: p.ancho > p.alto ? "horizontal" : "vertical",
    cursos: [],
    aspecto: Math.round((p.ancho / p.alto) * 10000) / 10000,
    vars: {
      nombre: { x: Number(p.nombre_x), y: Number(p.nombre_y), size: Number(p.nombre_tam), on: true, w: Number(p.nombre_ancho), peso: p.nombre_peso, color: p.nombre_color },
      curso: off,
      fecha: off,
      folio: off,
      qr: off,
    },
  };
};

/* Emite las de webinar pendientes y devuelve las de la cuenta (sesión real). */
const deCuentaBase = async (u: string, o: OpcionesConstancias): Promise<FilaConstancia[]> => {
  await repo.emitirWebinars(marcaDe(o), u, now());
  return repo.deCuenta(marcaDe(o), u);
};

/* Constancia de la cuenta para un webinar (landing). Emite la pendiente si el webinar ya concluyó. */
export const constanciaWebinar = async (u: string, slug: string, o: OpcionesConstancias): Promise<CertificateSummary | null> => {
  const f = (await deCuentaBase(u, o)).find((c) => c.tipo === "webinar" && c.ref === slug && c.origen !== "migrada");
  return f ? filaASummary(f) : null;
};

/* Sin nombre en el perfil no se descarga la constancia (decisión del 04/12/2026); se emite igual y queda lista. */
export const NOMBRE_PENDIENTE = "Completa tu perfil para descargar tu certificado";
export const SIN_VERTICAL = "Este certificado no tiene versión vertical";
/* Sin diseño asignado al curso o webinar no se abre un documento genérico de ejemplo: se avisa que aún no está. */
export const SIN_DISENO = "Constancia aún no disponible";

/* Nombre del titular. En demo, u ya es el nombre. Con sesión real, u es el cuentaId y el nombre sale de public.perfiles
   (esta marca): nunca se muestra ni se imprime el id. null = sin nombre o titular anonimizado (H-024). */
export const nombreTitular = async (u: string | null | undefined): Promise<string | null> => {
  if (!u) return null;
  if (!esCuentaId(u)) return u;
  return (await perfilDeCuenta(u))?.nombre ?? null;
};

export const summary = ({ u: _u, plantilla: p, ...c }: Certificate): CertificateSummary => (p ? c : { ...c, sinDiseno: true });

export const certificateFor = (u: string, ref: string): Certificate | undefined => db().constancias.find((c) => c.u === u && c.ref === ref);

/* ¿El alumno ya tiene constancia del curso? Con academia persistente también cuentan las migradas, que solo están en la base. */
export const tieneConstanciaCurso = async (u: string, ref: string): Promise<boolean> => {
  if (certificateFor(u, ref)) return true;
  if (!academiaPersistente() || !esCuentaId(u)) return false;
  return (await repo.deCuenta(marcaDe({}), u)).some((c) => c.tipo !== "webinar" && c.ref === ref);
};

const nextFolio = (): string => {
  const n = db().constancias.reduce((m, c) => Math.max(m, Number(c.folio.slice(-6)) || 0), 0) + 1;
  return `KI-${now().getFullYear()}-${String(n).padStart(6, "0")}`;
};

/* Emite la constancia una sola vez por alumno y curso o webinar. Devuelve la existente si ya se emitió. */
export const issueCertificate = (u: string, tipo: CertificateKind, ref: string, titulo: string): { cert: Certificate; nueva: boolean } => {
  const prev = certificateFor(u, ref);
  if (prev) return { cert: prev, nueva: false };
  const tpl = db().plantillas.find((t) => t.estado === "published" && t.cursos.includes(ref));
  const cert: Certificate = { folio: nextFolio(), u, tipo, ref, titulo, fecha: hoyMx(), origen: tipo === "webinar" ? "webinar" : "academia", plantilla: tpl?.id ?? null };
  db().constancias.push(cert);
  if (tpl) db().copias[cert.folio] = { plantilla: structuredClone(tpl), imagen: db().imagenes[tpl.id] ?? null };
  return { cert, nueva: true };
};

/* Constancia de curso o diplomado aprobado. Con academia persistente y cuenta real, se emite en public.constancias
   (folio de la secuencia y diseño asignado al curso) y queda también en memoria; si no, en memoria (demo). */
export const emitirConstanciaCurso = async (u: string, tipo: CertificateKind, ref: string, titulo: string): Promise<Certificate> => {
  if (!academiaPersistente() || !esCuentaId(u)) return issueCertificate(u, tipo, ref, titulo).cert;
  const prev = certificateFor(u, ref);
  if (prev) return prev;
  const f = await emitirConstanciaCursoBase(u, tipo, ref, titulo, now());
  const ya = certificateFor(u, ref);
  if (ya) return ya;
  const cert: Certificate = { folio: f.folio, u, tipo, ref, titulo, fecha: f.fecha, origen: "academia", plantilla: f.plantilla };
  db().constancias.push(cert);
  return cert;
};

/* Clave de la plantilla vertical vigente de un curso o webinar (decisión del 10/12/2026); null = solo horizontal. */
const claveVertical = async (tipo: CertificateKind, ref: string, marca: Marca, o: OpcionesConstancias): Promise<string | null> =>
  usarBase(o) ? ((await adminRepo.verticales(marca, grupoDeTipo(tipo))).get(ref) ?? null) : (db().verticales[`${grupoDeTipo(tipo)}:${ref}`] ?? null);

/* vertical: true solo si el curso o webinar tiene versión vertical (el campo no va si no la tiene). */
const conVertical = (c: CertificateSummary, hay: boolean): CertificateSummary => (hay ? { ...c, vertical: true } : c);

export const myCertificates = async (u: string, o: OpcionesConstancias = {}): Promise<CertificateSummary[]> => {
  if (usarBase(o)) {
    const filasC = await deCuentaBase(u, o);
    if (!filasC.length) return [];
    const marca = marcaDe(o);
    const [web, cur] = await Promise.all([adminRepo.verticales(marca, "webinars"), adminRepo.verticales(marca, "cursos")]);
    return filasC.map((f) => conVertical(filaASummary(f), (f.tipo === "webinar" ? web : cur).has(f.ref)));
  }
  return db()
    .constancias.filter((c) => c.u === u)
    .map((c) => conVertical(summary(c), !!db().verticales[`${grupoDeTipo(c.tipo)}:${c.ref}`]));
};

/* "Dra. Laura Méndez" -> "L. Méndez": la verificación pública no expone el nombre completo.
   Sin nombre (titular anonimizado, H-024) devuelve null: la constancia sigue siendo válida. */
export const shortName = (u: string | null | undefined): string | null => {
  const parts = (u ?? "").replace(/^(MVZ|Dra?\.|M\. en C\.|Esp\.)\s+/i, "").split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length < 2) return parts[0]!;
  return `${parts[0]![0]}. ${parts[parts.length - 1]}`;
};

export const verifyFolio = async (folio: string, o: OpcionesConstancias = {}): Promise<CertificateVerification> => {
  if (usarBase(o)) {
    const f = await repo.porFolio(folio);
    if (!f) throw notFound("No encontramos ese folio");
    return { folio: f.folio, titulo: f.titulo, tipo: f.tipo, fecha: f.fecha, titular: shortName(await nombreDeFila(f, o)) };
  }
  const c = db().constancias.find((x) => x.folio === folio);
  if (!c) throw notFound("No encontramos ese folio");
  return { folio: c.folio, titulo: c.titulo, tipo: c.tipo, fecha: c.fecha, titular: shortName(await nombreTitular(c.u)) };
};

/* Documento de una constancia de la base: el nombre sale del perfil del titular en la marca de la constancia. */
const documentoDeFila = async (f: FilaConstancia, o: OpcionesConstancias, orientacion: OrientacionDiseno = "horizontal"): Promise<CertificateDocument> => {
  const nombre = await nombreDeFila(f, o);
  if (!nombre) throw conflict(NOMBRE_PENDIENTE);
  /* Diseño original de Kirón si la constancia tiene uno cargado; si no, el diseño por defecto. La vertical usa la plantilla
     vertical vigente del curso o webinar. */
  const base = baseDisenos(o);
  const marca = (f.marca as Marca | null) ?? marcaDe(o);
  const clave = orientacion === "vertical" ? await claveVertical(f.tipo, f.ref, marca, o) : f.plantilla;
  if (orientacion === "vertical" && !clave) throw notFound(SIN_VERTICAL);
  const p = clave && base ? await repo.plantilla(marca, clave) : null;
  if (orientacion === "vertical" && !p) throw notFound(SIN_VERTICAL);
  if (!p) throw conflict(SIN_DISENO);
  return {
    constancia: filaASummary(f),
    plantilla: p ? plantillaOriginal(p) : null,
    imagen: p ? `${base}/${p.imagen_ruta}` : null,
    datos: { nombre: nombreParaConstancia(nombre), curso: f.titulo, fecha: f.fecha, folio: f.folio },
  };
};

/* Documento de una constancia del demo. Las emitidas en la academia usan la copia de su plantilla; las migradas, la
   plantilla vigente. */
const documentoDemo = async (c: Certificate, orientacion: OrientacionDiseno = "horizontal"): Promise<CertificateDocument> => {
  const nombre = await nombreTitular(c.u);
  if (!nombre) throw conflict(NOMBRE_PENDIENTE);
  if (orientacion === "vertical") {
    const clave = await claveVertical(c.tipo, c.ref, env.MARCA, {});
    const plantilla = clave ? db().plantillas.find((t) => t.id === clave) : undefined;
    if (!plantilla) throw notFound(SIN_VERTICAL);
    return {
      constancia: summary(c),
      plantilla,
      imagen: db().imagenes[plantilla.id] ?? null,
      datos: { nombre: nombreParaConstancia(nombre), curso: c.titulo, fecha: c.fecha, folio: c.folio },
    };
  }
  const copia = db().copias[c.folio];
  const plantilla = copia?.plantilla ?? (c.plantilla ? (db().plantillas.find((t) => t.id === c.plantilla) ?? null) : null);
  if (!plantilla) throw conflict(SIN_DISENO);
  return {
    constancia: summary(c),
    plantilla,
    imagen: copia ? copia.imagen : plantilla ? (db().imagenes[plantilla.id] ?? null) : null,
    datos: { nombre: nombreParaConstancia(nombre), curso: c.titulo, fecha: c.fecha, folio: c.folio },
  };
};

export const myCertificateDocument = async (u: string, folio: string, o: OpcionesConstancias = {}, orientacion: OrientacionDiseno = "horizontal"): Promise<CertificateDocument> => {
  if (usarBase(o)) {
    const f = await repo.porFolio(folio);
    if (!f || f.cuenta_id !== u) throw notFound("Certificado no encontrado");
    return documentoDeFila(f, o, orientacion);
  }
  const c = db().constancias.find((x) => x.folio === folio && x.u === u);
  if (!c) throw notFound("Certificado no encontrado");
  return documentoDemo(c, orientacion);
};

/* Cualquier constancia, para descargarla desde el administrador. */
export const documentoAdmin = async (folio: string, o: OpcionesConstancias = {}, orientacion: OrientacionDiseno = "horizontal"): Promise<CertificateDocument> => {
  if (usarBase(o)) {
    const f = await repo.porFolio(folio);
    if (!f || (f.marca !== null && f.marca !== marcaDe(o))) throw notFound("Certificado no encontrado");
    return documentoDeFila(f, o, orientacion);
  }
  const c = db().constancias.find((x) => x.folio === folio);
  if (!c) throw notFound("Certificado no encontrado");
  return documentoDemo(c, orientacion);
};
