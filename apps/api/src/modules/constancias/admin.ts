/* Constancias en el administrador (decisión del 10/12/2026): emitidas y diseños, separados en cursos y diplomados, y
   webinars. Las constancias solo se emiten por las reglas; aquí se consultan, se descargan y se manejan sus diseños
   (subir, acomodar el nombre y asignar a cursos o webinars). Nunca se emiten ni se revocan a mano.
   Dos fuentes con el mismo contrato:
   - Supabase (sesión real + DATABASE_URL): admin-repository.ts y el bucket "constancias".
   - Memoria (demo, ADR-003): db().constancias y db().plantillas (las plantillas con tipo "webinar" son de webinars). */
import {
  CAJA_NOMBRE_INICIAL,
  CONSTANCIAS_POR_PAGINA,
  normalize,
  orientacionDe,
  orientacionDeDiseno,
  tipoDisenoDe,
  type CajaNombre,
  type CertTemplate,
  type ConstanciaAdminFila,
  type ConstanciaDeRef,
  type DisenoRefAlta,
  type OrientacionDiseno,
  type ConstanciasAdminPagina,
  type DisenoAlta,
  type DisenoConstancia,
  type DisenoEdicion,
  type DisenoUsosRespuesta,
  type GrupoConstancias,
  type OpcionConstancia,
} from "@kiron/shared";
import { badRequest, conflict, HttpError, notFound } from "../../lib/http";
import { db } from "../../store";
import { allCourses } from "../cursos/service";
import { defaultVars } from "../plantillas/service";
import { NEXT_SLUG } from "../webinars/service";
import * as repo from "./admin-repository";
import { almacenDisenosSupabase, claveNueva, leerDiseno, rutaDiseno, SIN_ALMACEN } from "./disenos-storage";
import { baseDisenos, marcaDe, nombreTitular, usarBase, type OpcionesConstancias } from "./service";

export interface FiltroEmitidas {
  buscar?: string;
  ref?: string;
  pagina?: number;
}

const enGrupo = (g: GrupoConstancias, tipo: string) => (g === "webinars" ? tipo === "webinar" : tipo !== "webinar");
const num = (v: unknown) => Number(v ?? 0);
const redondear = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
/* DD/MM/AAAA -> AAAAMMDD para ordenar. */
const orden = (f: string) => f.split("/").reverse().join("");

/* ---------- Emitidas ---------- */
export async function listarEmitidas(g: GrupoConstancias, f: FiltroEmitidas, o: OpcionesConstancias = {}): Promise<ConstanciasAdminPagina> {
  const pagina = Math.max(1, f.pagina ?? 1);
  const desde = (pagina - 1) * CONSTANCIAS_POR_PAGINA;
  const buscar = f.buscar?.trim() || null;
  if (usarBase(o)) {
    const lista = await repo.emitidas(marcaDe(o), g, buscar, f.ref || null, CONSTANCIAS_POR_PAGINA, desde);
    return {
      filas: lista.map((r) => ({ folio: r.folio, tipo: r.tipo, ref: r.ref, titulo: r.titulo, fecha: r.fecha, nombre: r.nombre, correo: r.correo, diseno: r.plantilla })),
      total: num(lista[0]?.total),
      pagina,
      porPagina: CONSTANCIAS_POR_PAGINA,
      demo: false,
    };
  }
  const q = buscar ? normalize(buscar) : null;
  const todas: ConstanciaAdminFila[] = [];
  for (const c of db().constancias) {
    if (!enGrupo(g, c.tipo) || (f.ref && c.ref !== f.ref)) continue;
    const nombre = await nombreTitular(c.u);
    if (q && !normalize(c.folio).includes(q) && !normalize(nombre ?? "").includes(q) && !normalize(c.titulo).includes(q)) continue;
    todas.push({ folio: c.folio, tipo: c.tipo, ref: c.ref, titulo: c.titulo, fecha: c.fecha, nombre, correo: null, diseno: c.plantilla });
  }
  todas.sort((a, b) => orden(b.fecha).localeCompare(orden(a.fecha)) || b.folio.localeCompare(a.folio));
  return { filas: todas.slice(desde, desde + CONSTANCIAS_POR_PAGINA), total: todas.length, pagina, porPagina: CONSTANCIAS_POR_PAGINA, demo: true };
}

/* ---------- Cursos o webinars asignables ---------- */
const plantillasDe = (g: GrupoConstancias): CertTemplate[] => db().plantillas.filter((t) => (t.tipo ?? "curso") === tipoDisenoDe(g));

export async function listarOpciones(g: GrupoConstancias, o: OpcionesConstancias = {}): Promise<OpcionConstancia[]> {
  if (usarBase(o))
    return (await repo.opciones(marcaDe(o), g)).map((r) => ({ ref: r.ref, titulo: r.titulo, emitidas: num(r.emitidas), diseno: r.diseno, ...(r.vertical ? { vertical: r.vertical } : {}) }));
  const base: Array<{ ref: string; titulo: string }> =
    g === "webinars"
      ? [...db().webinarsNuevos, ...db().historial].filter((w) => w.slug !== NEXT_SLUG).map((w) => ({ ref: w.slug, titulo: w.titulo }))
      : allCourses()
          .filter((r) => r.estado !== "papelera")
          .map((r) => ({ ref: r.course.slug, titulo: r.course.title }));
  const mapa = new Map<string, OpcionConstancia>();
  const tpls = plantillasDe(g);
  const disenoDe = (ref: string) => tpls.find((t) => t.estado === "published" && t.cursos.includes(ref))?.id ?? null;
  const verticalDe = (ref: string) => {
    const v = db().verticales[`${g}:${ref}`];
    return v ? { vertical: v } : {};
  };
  for (const b of base) if (!mapa.has(b.ref)) mapa.set(b.ref, { ...b, emitidas: 0, diseno: disenoDe(b.ref), ...verticalDe(b.ref) });
  for (const c of db().constancias) {
    if (!enGrupo(g, c.tipo)) continue;
    const m = mapa.get(c.ref) ?? { ref: c.ref, titulo: c.titulo, emitidas: 0, diseno: disenoDe(c.ref), ...verticalDe(c.ref) };
    m.emitidas++;
    mapa.set(c.ref, m);
  }
  return [...mapa.values()].sort((a, b) => a.titulo.localeCompare(b.titulo, "es") || a.ref.localeCompare(b.ref));
}

/* ---------- Diseños ---------- */
const usosDe = (clave: string, opts: OpcionConstancia[], porDiseno: Map<string, number>): OpcionConstancia[] =>
  opts
    .filter((x) => x.diseno === clave || x.vertical === clave || porDiseno.has(`${clave}\u0000${x.ref}`))
    .map((x) => ({ ...x, emitidas: porDiseno.get(`${clave}\u0000${x.ref}`) ?? 0 }));

const demoADiseno = (t: CertTemplate, opts: OpcionConstancia[], porDiseno: Map<string, number>): DisenoConstancia => {
  const v = t.vars.nombre;
  const usos = usosDe(t.id, opts, porDiseno);
  return {
    clave: t.id,
    nombre: t.nombre,
    tipo: t.tipo ?? "curso",
    imagen: db().imagenes[t.id] ?? null,
    aspecto: t.aspecto ?? (t.orientacion === "vertical" ? 8.5 / 11 : 11 / 8.5),
    caja: { x: v.x, y: v.y, w: v.w ?? CAJA_NOMBRE_INICIAL.w, tam: v.size, peso: v.peso ?? CAJA_NOMBRE_INICIAL.peso, color: v.color ?? CAJA_NOMBRE_INICIAL.color },
    usos,
    emitidas: usos.reduce((s, u) => s + u.emitidas, 0),
  };
};

const filaADiseno = (d: repo.FilaDiseno, o: OpcionesConstancias, opts: OpcionConstancia[], porDiseno: Map<string, number>): DisenoConstancia => {
  const base = baseDisenos(o);
  const usos = usosDe(d.clave, opts, porDiseno);
  return {
    clave: d.clave,
    nombre: d.nombre,
    tipo: d.tipo,
    imagen: base ? `${base}/${d.imagen_ruta}` : null,
    aspecto: redondear(d.ancho / d.alto, 4),
    caja: { x: num(d.nombre_x), y: num(d.nombre_y), w: num(d.nombre_ancho), tam: num(d.nombre_tam), peso: num(d.nombre_peso), color: d.nombre_color },
    usos,
    emitidas: usos.reduce((s, u) => s + u.emitidas, 0),
  };
};

const usoDemo = (g: GrupoConstancias): Map<string, number> => {
  const m = new Map<string, number>();
  for (const c of db().constancias) if (c.plantilla && enGrupo(g, c.tipo)) m.set(`${c.plantilla}\u0000${c.ref}`, (m.get(`${c.plantilla}\u0000${c.ref}`) ?? 0) + 1);
  return m;
};

export async function listarDisenos(g: GrupoConstancias, o: OpcionesConstancias = {}): Promise<DisenoConstancia[]> {
  const opts = await listarOpciones(g, o);
  if (!usarBase(o)) {
    const uso = usoDemo(g);
    return plantillasDe(g).map((t) => demoADiseno(t, opts, uso));
  }
  const marca = marcaDe(o);
  const [filasD, uso] = await Promise.all([repo.disenos(marca, tipoDisenoDe(g)), repo.usoDisenos(marca, g)]);
  const porDiseno = new Map(uso.map((u) => [`${u.plantilla}\u0000${u.ref}`, num(u.n)]));
  return filasD.map((d) => filaADiseno(d, o, opts, porDiseno));
}

/* Diseño y su grupo; 404 si no existe en esta marca. */
async function disenoCompleto(clave: string, o: OpcionesConstancias): Promise<DisenoConstancia> {
  let tipo: "curso" | "webinar" | null;
  if (usarBase(o)) tipo = (await repo.diseno(marcaDe(o), clave))?.tipo ?? null;
  else tipo = db().plantillas.find((t) => t.id === clave)?.tipo ?? (db().plantillas.some((t) => t.id === clave) ? "curso" : null);
  if (!tipo) throw notFound("Diseño no encontrado");
  const d = (await listarDisenos(tipo === "webinar" ? "webinars" : "cursos", o)).find((x) => x.clave === clave);
  if (!d) throw notFound("Diseño no encontrado");
  return d;
}

export async function crearDiseno(g: GrupoConstancias, alta: DisenoAlta, o: OpcionesConstancias = {}): Promise<DisenoConstancia> {
  const img = leerDiseno(alta.imagen);
  const tipo = tipoDisenoDe(g);
  if (!usarBase(o)) {
    const s = db();
    const n = s.plantillas.reduce((m, t) => Math.max(m, Number(/^c(\d+)$/.exec(t.id)?.[1] ?? 0)), 0) + 1;
    const orientacion = alta.ancho >= alta.alto ? "horizontal" : "vertical";
    const vars = defaultVars(orientacion);
    const c = CAJA_NOMBRE_INICIAL;
    const t: CertTemplate = {
      id: `c${n}`,
      nombre: alta.nombre,
      estado: "published",
      orientacion,
      cursos: [],
      tipo,
      aspecto: redondear(alta.ancho / alta.alto, 4),
      vars: {
        nombre: { x: c.x, y: c.y, size: c.tam, on: true, w: c.w, peso: c.peso, color: c.color },
        curso: { ...vars.curso, on: false },
        fecha: { ...vars.fecha, on: false },
        folio: { ...vars.folio, on: false },
        qr: { ...vars.qr, on: false },
      },
    };
    s.plantillas.push(t);
    s.imagenes[t.id] = `data:${img.mime};base64,${Buffer.from(img.bytes).toString("base64")}`;
    return disenoCompleto(t.id, o);
  }
  const almacen = o.almacenDisenos !== undefined ? o.almacenDisenos : almacenDisenosSupabase();
  if (!almacen) throw new HttpError(503, SIN_ALMACEN);
  const marca = marcaDe(o);
  const clave = claveNueva();
  const ruta = rutaDiseno(marca, clave, img.tipo);
  await almacen.subir(ruta, img);
  try {
    await repo.altaDiseno(marca, { clave, nombre: alta.nombre, tipo, ruta, ancho: alta.ancho, alto: alta.alto });
  } catch (e) {
    await almacen.borrar(ruta);
    throw e;
  }
  return disenoCompleto(clave, o);
}

export async function editarDiseno(clave: string, e: DisenoEdicion, o: OpcionesConstancias = {}): Promise<DisenoConstancia> {
  const caja: Partial<CajaNombre> = e.caja ?? {};
  if (usarBase(o)) {
    if (!(await repo.editarDiseno(marcaDe(o), clave, e.nombre ?? null, caja))) throw notFound("Diseño no encontrado");
    return disenoCompleto(clave, o);
  }
  const t = db().plantillas.find((x) => x.id === clave);
  if (!t) throw notFound("Diseño no encontrado");
  if (e.nombre !== undefined) t.nombre = e.nombre;
  const v = t.vars.nombre;
  t.vars.nombre = {
    ...v,
    on: true,
    ...(caja.x !== undefined ? { x: caja.x } : {}),
    ...(caja.y !== undefined ? { y: caja.y } : {}),
    ...(caja.w !== undefined ? { w: caja.w } : {}),
    ...(caja.tam !== undefined ? { size: caja.tam } : {}),
    ...(caja.peso !== undefined ? { peso: caja.peso } : {}),
    ...(caja.color !== undefined ? { color: caja.color } : {}),
  };
  return disenoCompleto(clave, o);
}

/* refs: cursos o webinars que quedan con este diseño (uno por curso o webinar: se quita de los demás diseños). Las
   constancias ya emitidas de esos cursos o webinars sin diseño lo toman; las que tenían uno lo conservan. */
export async function asignarDiseno(clave: string, refs: string[], o: OpcionesConstancias = {}): Promise<DisenoUsosRespuesta> {
  const actual = await disenoCompleto(clave, o);
  const g: GrupoConstancias = actual.tipo === "webinar" ? "webinars" : "cursos";
  const validos = new Set((await listarOpciones(g, o)).map((x) => x.ref));
  const lista = [...new Set(refs)];
  if (lista.some((r) => !validos.has(r))) throw notFound(g === "webinars" ? "Alguno de los webinars no existe" : "Alguno de los cursos no existe");
  let actualizadas: number;
  if (usarBase(o)) actualizadas = await repo.asignar(marcaDe(o), g, clave, lista);
  else {
    const t = db().plantillas.find((x) => x.id === clave)!;
    for (const otra of plantillasDe(g)) if (otra.id !== clave) otra.cursos = otra.cursos.filter((r) => !lista.includes(r));
    t.cursos = lista;
    t.estado = "published";
    actualizadas = 0;
    for (const c of db().constancias)
      if (!c.plantilla && enGrupo(g, c.tipo) && lista.includes(c.ref)) {
        c.plantilla = clave;
        actualizadas++;
      }
  }
  return { diseno: await disenoCompleto(clave, o), actualizadas };
}

/* ---------- Constancia de cada curso o webinar (decisión del 10/12/2026) ----------
   Desde la fila del webinar o del curso: la plantilla horizontal (con la que se emiten sus constancias) y una vertical
   opcional que el médico puede elegir al descargar. Cada plantilla es un diseño normal (aparece en la galería) y su espacio
   del nombre se edita con PATCH /constancias/disenos/:clave. */
const ORIENTACION_TXT: Record<OrientacionDiseno, string> = { horizontal: "Horizontal", vertical: "Vertical" };

async function opcionDe(g: GrupoConstancias, ref: string, o: OpcionesConstancias): Promise<OpcionConstancia> {
  const x = (await listarOpciones(g, o)).find((r) => r.ref === ref);
  if (!x) throw notFound(g === "webinars" ? "Webinar no encontrado" : "Curso no encontrado");
  return x;
}

/* La de por defecto (con la que se emiten) va en la pestaña de su orientación real; la versión alterna solo cuenta si es
   vertical y la de por defecto horizontal (el médico la descarga como "vertical"). Sin plantilla, la de por defecto es la
   vertical (21/12/2026): la primera que se suba, vertical u horizontal, es con la que se emiten. */
export async function constanciaDeRef(g: GrupoConstancias, ref: string, o: OpcionesConstancias = {}): Promise<ConstanciaDeRef> {
  const x = await opcionDe(g, ref, o);
  const disenos = await listarDisenos(g, o);
  const de = (clave: string | null | undefined) => (clave ? (disenos.find((d) => d.clave === clave) ?? null) : null);
  const principal = de(x.diseno);
  const porDefecto: OrientacionDiseno = principal ? orientacionDeDiseno(principal) : "vertical";
  const alterna = de(x.vertical);
  const vertical = porDefecto === "vertical" ? principal : alterna && alterna.clave !== principal?.clave && orientacionDeDiseno(alterna) === "vertical" ? alterna : null;
  return { grupo: g, ref, titulo: x.titulo, emitidas: x.emitidas, horizontal: porDefecto === "horizontal" ? principal : null, vertical, porDefecto };
}

async function ponerVertical(g: GrupoConstancias, ref: string, clave: string | null, o: OpcionesConstancias): Promise<void> {
  if (usarBase(o)) {
    if (!(await repo.asignarVertical(marcaDe(o), g, ref, clave))) throw notFound(g === "webinars" ? "Webinar no encontrado" : "Curso no encontrado");
    return;
  }
  const k = `${g}:${ref}`;
  if (clave) db().verticales[k] = clave;
  else delete db().verticales[k];
}

/* Sube la plantilla de una orientación y la deja como la de ese curso o webinar. La horizontal la toman también sus
   constancias ya emitidas sin diseño (como al asignar desde la galería); la anterior se queda en la galería. */
export async function subirDisenoRef(g: GrupoConstancias, ref: string, orientacion: OrientacionDiseno, alta: DisenoRefAlta, o: OpcionesConstancias = {}): Promise<ConstanciaDeRef> {
  const x = await opcionDe(g, ref, o);
  if (orientacionDe(alta.ancho, alta.alto) !== orientacion)
    throw badRequest(orientacion === "horizontal" ? "La plantilla horizontal debe ser más ancha que alta" : "La plantilla vertical debe ser más alta que ancha");
  const nombre = `${x.titulo} · ${ORIENTACION_TXT[orientacion]}`.slice(0, 200);
  /* Al cambiar la plantilla, la nueva conserva el espacio del nombre de la anterior (suele ser la misma con correcciones). */
  const actual = await constanciaDeRef(g, ref, o);
  const antes = actual[orientacion];
  const d = await crearDiseno(g, { ...alta, nombre }, o);
  if (antes) await editarDiseno(d.clave, { caja: antes.caja }, o);
  /* Vertical con una de por defecto horizontal (o el diseño de Kirón): es la versión alterna, como siempre. */
  if (orientacion === "vertical" && actual.porDefecto === "horizontal") {
    await ponerVertical(g, ref, d.clave, o);
    return constanciaDeRef(g, ref, o);
  }
  /* Si no, pasa a ser la de por defecto y la toman las ya emitidas. Una horizontal que entra sobre una vertical deja a la
     vertical como versión alterna; una vertical que reemplaza a otra vertical quita la alterna (ya no aplica). */
  const actualizadas = await reemplazarHorizontal(g, ref, d.clave, o);
  if (orientacion === "vertical") await ponerVertical(g, ref, null, o);
  else if (actual.porDefecto === "vertical") await ponerVertical(g, ref, actual.vertical?.clave ?? null, o);
  return { ...(await constanciaDeRef(g, ref, o)), actualizadas };
}

/* Plantilla horizontal nueva (decisión del 11/12/2026): queda asignada al curso o webinar y TODAS sus constancias ya
   emitidas la toman, para que salgan corregidas. Folio, titular y fecha no cambian. Devuelve cuántas cambiaron. */
async function reemplazarHorizontal(g: GrupoConstancias, ref: string, clave: string, o: OpcionesConstancias): Promise<number> {
  if (usarBase(o)) return repo.reemplazarPlantilla(marcaDe(o), g, ref, clave);
  for (const t of plantillasDe(g)) t.cursos = t.id === clave ? [ref] : t.cursos.filter((r) => r !== ref);
  const t = db().plantillas.find((x) => x.id === clave)!;
  t.estado = "published";
  let n = 0;
  for (const c of db().constancias)
    if (enGrupo(g, c.tipo) && c.ref === ref && c.plantilla !== clave) {
      c.plantilla = clave;
      n++;
    }
  return n;
}

/* Quita la versión vertical: el médico vuelve a descargar solo la horizontal. El diseño se queda en la galería. */
export async function quitarVertical(g: GrupoConstancias, ref: string, o: OpcionesConstancias = {}): Promise<ConstanciaDeRef> {
  await opcionDe(g, ref, o);
  await ponerVertical(g, ref, null, o);
  return constanciaDeRef(g, ref, o);
}

/* ---------- Borrar un diseño sin emitir (10/12/2026) ----------
   Solo si ninguna constancia emitida lo usa (se dibuja al abrirlas). Se quita de los cursos y webinars que lo tenían, en
   horizontal o vertical. La imagen se borra de Storage solo si la subió el administrador (diseno_*): los diseños originales
   de WordPress conservan su archivo. */
export const DISENO_CON_EMITIDAS = "Este diseño ya tiene constancias emitidas: no se puede borrar";

export async function borrarDiseno(clave: string, o: OpcionesConstancias = {}): Promise<void> {
  const d = await disenoCompleto(clave, o);
  if (d.emitidas > 0) throw conflict(DISENO_CON_EMITIDAS);
  if (usarBase(o)) {
    let ruta: string | null;
    try {
      ruta = await repo.borrarDiseno(marcaDe(o), clave);
    } catch (e) {
      if (e instanceof Error && /constancias emitidas/.test(`${e.message} ${String((e as { cause?: unknown }).cause ?? "")}`)) throw conflict(DISENO_CON_EMITIDAS);
      throw e;
    }
    if (!ruta) throw notFound("Diseño no encontrado");
    const almacen = o.almacenDisenos !== undefined ? o.almacenDisenos : almacenDisenosSupabase();
    if (almacen && clave.startsWith("diseno_")) await almacen.borrar(ruta);
    return;
  }
  const s = db();
  if (s.constancias.some((c) => c.plantilla === clave)) throw conflict(DISENO_CON_EMITIDAS);
  s.plantillas = s.plantillas.filter((t) => t.id !== clave);
  delete s.imagenes[clave];
  for (const [k, v] of Object.entries(s.verticales)) if (v === clave) delete s.verticales[k];
}
