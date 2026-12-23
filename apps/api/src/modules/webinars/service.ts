/* Webinars. Dos fuentes con el mismo contrato (packages/shared/src/api.ts):
   - Memoria (AUTH_MODE=demo, ADR-003): el próximo webinar real ("proximo"), el historial de ejemplo y los que crea el
     equipo; el flyer queda como data URL. Se pierde al reiniciar la API.
   - Supabase (sesión real + DATABASE_URL, 20261209000000_webinars.sql): webinars y registros en la base y el flyer en
     Storage. Sin datos de ejemplo. "proximo" es un alias del siguiente webinar publicado que no ha terminado.
   Sesión en vivo: en Facebook Live (aclaración del 09/12/2026). La liga se manda a los inscritos y la ve en la landing
   quien está registrado. Los eventos en Zoom (08/12/2026) siguen funcionando: su liga solo la ve el admin.
   Cloudflare Stream no se conecta; "youtube" queda para grabaciones y para eventos anteriores a Zoom. */
import { randomBytes } from "node:crypto";
import {
  aplicarAviso,
  ASISTENCIA_NO_DISPONIBLE,
  constanciaWebinarDesde,
  estadoWebinar,
  FACEBOOK_KIRON,
  isoToMx,
  resumenVista,
  segundosVistos,
  vistaSuficiente,
  youtubeId,
  type AdminWebinar,
  type AdminWebinarList,
  type MyWebinarStatus,
  type NextWebinar,
  type WebinarCreateRequest,
  type WebinarGrabacion,
  type WebinarRegistradoDatos,
  type WebinarSummary,
  type WebinarVista,
  type WebinarVistaRequest,
} from "@kiron/shared";
import { env, urlWeb, type Env } from "../../env";
import { db, type StoredWebinar } from "../../store";
import { now } from "../../lib/clock";
import { badRequest, conflict, HttpError, notFound } from "../../lib/http";
import { awardRule } from "../club/service";
import { certificateFor, constanciaWebinar, issueCertificate, nombreTitular, summary } from "../constancias/service";
import { almacenSupabase, leerFlyer, rutaFlyer, type AlmacenFlyers } from "./flyers";
import * as repo from "./repository";
import type { DatosWebinar, FilaWebinar } from "./repository";

type Marca = Env["MARCA"];

/* asistenciaSimulada: el botón del demo registra la asistencia en cualquier momento (AUTH_MODE=demo). Con sesión real no
   existe todavía la medición de minutos del reproductor (decisión del 07/12/2026).
   persistente: usar Supabase (sesión real con base de datos). Se evalúa en cada petición.
   flyers / webBase: Storage y URL pública de la web; por defecto los reales (las pruebas los sustituyen). */
export interface OpcionesWebinars {
  asistenciaSimulada: boolean;
  persistente?: () => boolean;
  marca?: Marca;
  flyers?: AlmacenFlyers | null;
  webBase?: string | null;
}

/* Slug reservado del próximo webinar. GET /api/webinars/proximo es una excepción explícita del contrato: devuelve
   NextWebinar (contador del inicio), no WebinarSummary. Por eso ningún webinar nuevo puede usar este slug. */
export const NEXT_SLUG = "proximo";
const STREAM_SERVER = "rtmps://live.cloudflare.com:443/live/";
export const CLOUDFLARE_NO_DISPONIBLE = "La transmisión por Zoom con el reproductor del sitio todavía no está conectada. Usa YouTube en vivo no listado.";
export const SLUG_CON_REGISTROS = "No se puede cambiar la dirección: ya hay médicos registrados y el enlace que recibieron dejaría de servir.";
export const BORRAR_CON_REGISTROS = "No se puede borrar: ya hay médicos registrados. Despublícalo para quitarlo del sitio.";
/* Con sesión real la asistencia se guarda con el id de la cuenta: se muestra el nombre del perfil, nunca el id. */
export const SIN_NOMBRE = "Médico sin nombre en su perfil";
export const CUENTA_ELIMINADA = "Cuenta eliminada";
/* Registro tardío y vista medida de la grabación (23/12/2026). */
export const REGISTRO_SIN_GRABACION = "Este webinar ya concluyó y no tiene grabación: el registro está cerrado.";
export const VISTA_SIN_GRABACION = "Este webinar no tiene grabación que medir.";
export const VISTA_SIN_REGISTRO = "Regístrate al webinar para que cuente lo que ves de la grabación.";
export const VISTA_DURACION = "La duración del video no es válida.";
export const GRABACION_PASADA = "Una grabación es de un webinar que ya terminó: usa una fecha y hora pasadas";

const usarBase = (o: OpcionesWebinars): boolean => o.persistente?.() ?? false;
const marcaDe = (o: OpcionesWebinars): Marca => o.marca ?? env.MARCA;
const webDe = (o: OpcionesWebinars): string => (o.webBase !== undefined ? o.webBase : urlWeb(env)) ?? "";
export const landingBase = (o: OpcionesWebinars): string => `${webDe(o)}/webinar/`;
const almacen = (o: OpcionesWebinars): AlmacenFlyers => {
  const a = o.flyers !== undefined ? o.flyers : almacenSupabase();
  if (!a) throw new HttpError(503, "No se pudo guardar el flyer. Intenta de nuevo en unos minutos.");
  return a;
};
const ytUrl = (id: string | null): string => (id ? `https://youtu.be/${id}` : "");

/* ---------- Horario: captura en hora del centro de México (UTC-6 fijo), guardado en UTC ---------- */

const MX = "-06:00";
export const inicioUtc = (fecha: string, hora: string): string => new Date(`${fecha}T${hora}:00${MX}`).toISOString();
/* UTC -> fecha AAAA-MM-DD y hora HH:MM en UTC-6. */
export const horarioMx = (inicio: string): { fecha: string; hora: string } => {
  const s = new Date(Date.parse(inicio) - 6 * 3_600_000).toISOString();
  return { fecha: s.slice(0, 10), hora: s.slice(11, 16) };
};
const DIAS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];

/* Una grabación (webinar que ya pasó, solo con su video) se guarda como webinar de YouTube cuyo video es la grabación:
   sin transmisión que configurar ni registro (ya concluyó). */
const normalizar = (body: WebinarCreateRequest): WebinarCreateRequest =>
  body.tipo === "grabacion" ? { ...body, modo: "youtube", youtube: body.grabacion ?? "" } : body;

/* Validaciones comunes del alta y la edición. Evento: la fecha tiene que ser futura solo si el horario es nuevo o cambió.
   Grabación: el webinar ya tiene que haber terminado. */
const validarHorario = (body: WebinarCreateRequest, exigirFuturo: boolean) => {
  const t0 = Date.parse(inicioUtc(body.fecha, body.hora));
  if (body.tipo === "grabacion") {
    if (t0 + body.duracion * 60_000 > now().getTime()) throw badRequest(GRABACION_PASADA);
  } else if (exigirFuturo && t0 <= now().getTime()) throw badRequest("La fecha y la hora tienen que ser futuras");
  if (body.umbral > body.duracion) throw badRequest("Los minutos para contar asistencia van de 1 a la duración del webinar");
  if (body.slug === NEXT_SLUG) throw badRequest(`La dirección "${NEXT_SLUG}" está reservada para el próximo webinar; usa otra`);
};

/* ========================= Memoria (AUTH_MODE=demo) ========================= */

const nextSummary = (): WebinarSummary => {
  const w = db().webinar;
  return {
    slug: NEXT_SLUG,
    titulo: w.title,
    subtitulo: w.sub,
    tituloEn: "",
    subtituloEn: "",
    descripcion: "",
    descripcionEn: "",
    grado: w.deg,
    ponente: w.speaker,
    inicio: w.startsAt,
    fecha: isoToMx(w.date),
    hora: w.time.slice(0, 5),
    duracion: 90,
    umbral: 45,
    flyer: w.img,
    modo: "cloudflare",
    publicado: true,
    categoria: "",
    especie: null,
  };
};

const toSummary = (w: StoredWebinar): WebinarSummary => ({
  slug: w.slug,
  titulo: w.titulo,
  subtitulo: w.subtitulo,
  tituloEn: w.tituloEn,
  subtituloEn: w.subtituloEn,
  descripcion: w.descripcion ?? "",
  descripcionEn: w.descripcionEn ?? "",
  grado: w.grado,
  ponente: w.ponente,
  inicio: `${w.fecha}T${w.hora}:00${MX}`,
  fecha: isoToMx(w.fecha),
  hora: w.hora,
  duracion: w.duracion,
  umbral: w.umbral,
  flyer: w.flyer,
  modo: w.modo,
  publicado: w.publicado,
  categoria: w.categoria ?? "",
  especie: w.especie ?? null,
});

const toAdmin = (w: StoredWebinar, o: OpcionesWebinars): AdminWebinar => {
  const s = db();
  const base = toSummary(w);
  return {
    ...base,
    servidor: w.modo === "cloudflare" ? STREAM_SERVER : "",
    clave: w.modo === "cloudflare" ? w.clave : "",
    youtube: w.youtube,
    grabacion: w.grabacion ?? "",
    zoom: w.zoom ?? "",
    facebook: w.facebook ?? "",
    landing: landingBase(o) + w.slug,
    estado: estadoWebinar(base, now().getTime()),
    registrados: s.registros.filter((r) => r.slug === w.slug).length,
    asistentes: s.asistencias.filter((r) => r.slug === w.slug).length,
  };
};

const stored = (slug: string) => db().webinarsNuevos.find((w) => w.slug === slug);

/* Webinar visible al público: el próximo, o uno nuevo publicado. */
const publicWebinar = (slug: string): WebinarSummary => {
  if (slug === NEXT_SLUG) return nextSummary();
  const w = stored(slug);
  if (!w || !w.publicado) throw notFound("Webinar no encontrado");
  return toSummary(w);
};

/* Demo: grabación del webinar (el próximo no tiene). */
const grabacionDemo = (slug: string): string | null => {
  const w = stored(slug);
  return w ? (youtubeId(w.grabacion) ?? null) : null;
};

const vistaDemo = (u: string, slug: string) => db().vistas.find((x) => x.u === u && x.slug === slug);

const resumenDe = (avance: { tramos: [number, number][]; duracion: number } | null | undefined): WebinarVista | null =>
  avance ? resumenVista(segundosVistos(avance.tramos), avance.duracion) : null;

/* Demo: la constancia del registro tardío se emite al llegar al 85 % de la grabación, desde el día siguiente a las 8:00 a.m.
   (con sesión real lo hace public.emitir_constancias_webinar). */
const emitirTardiaDemo = (u: string, slug: string): void => {
  const w = stored(slug);
  const r = db().registros.find((x) => x.u === u && x.slug === slug);
  const v = vistaDemo(u, slug);
  if (!w || !r?.tardio || !v || certificateFor(u, slug)) return;
  if (!vistaSuficiente(segundosVistos(v.avance.tramos), v.avance.duracion)) return;
  if (now().getTime() < constanciaWebinarDesde(toSummary(w).inicio).getTime()) return;
  issueCertificate(u, "webinar", slug, `Webinar · ${w.titulo}`);
};

const statusOf = (u: string, slug: string, o: OpcionesWebinars, puntos = 0): MyWebinarStatus => {
  const s = db();
  emitirTardiaDemo(u, slug);
  const cert = certificateFor(u, slug);
  const w = stored(slug);
  const reg = s.registros.find((r) => r.u === u && r.slug === slug);
  const registrado = !!reg;
  const tardio = !!reg?.tardio;
  return {
    slug,
    registrado,
    asistio: s.asistencias.some((r) => r.u === u && r.slug === slug),
    youtube: w?.modo === "youtube" ? w.youtube : null,
    puntos,
    constancia: cert ? summary(cert) : null,
    asistenciaDisponible: o.asistenciaSimulada,
    transmision: registrado && w?.modo === "facebook" ? w.facebook || FACEBOOK_KIRON : null,
    constanciaDesde: w ? constanciaWebinarDesde(toSummary(w).inicio).toISOString() : null,
    tardio,
    vista: tardio ? resumenDe(vistaDemo(u, slug)?.avance) : null,
  };
};

const memoria = {
  storedOrThrow(slug: string): StoredWebinar {
    const w = stored(slug);
    if (!w) throw notFound("Webinar no encontrado");
    return w;
  },
  guardar(body: WebinarCreateRequest, previo: StoredWebinar | null): StoredWebinar {
    return {
      slug: body.slug,
      titulo: body.titulo,
      subtitulo: body.subtitulo ?? "",
      tituloEn: body.tituloEn,
      subtituloEn: body.subtituloEn ?? "",
      descripcion: body.descripcion?.trim() ?? "",
      descripcionEn: body.descripcionEn?.trim() ?? "",
      grado: body.grado,
      ponente: body.ponente,
      fecha: body.fecha,
      hora: body.hora,
      duracion: body.duracion,
      umbral: body.umbral,
      publicado: body.publicado,
      modo: body.modo,
      youtube: body.modo === "youtube" ? (body.youtube ?? "") : "",
      zoom: body.modo === "zoom" ? (body.zoom?.trim() ?? "") : "",
      facebook: body.modo === "facebook" ? body.facebook?.trim() || FACEBOOK_KIRON : "",
      grabacion: body.grabacion ?? "",
      flyer: body.flyer === undefined ? (previo?.flyer ?? null) : body.flyer,
      /* En la plataforma la clave la genera Cloudflare Stream. */
      clave: previo?.clave ?? "ejemplo-" + randomBytes(6).toString("hex"),
      categoria: body.categoria?.trim() ?? "",
      especie: body.especie ?? null,
    };
  },
};

/* ========================= Supabase (sesión real) ========================= */

const filaASummary = (f: FilaWebinar, o: OpcionesWebinars): WebinarSummary => {
  const { fecha, hora } = horarioMx(f.inicio);
  return {
    slug: f.slug,
    titulo: f.titulo,
    subtitulo: f.subtitulo ?? "",
    tituloEn: f.titulo_en,
    subtituloEn: f.subtitulo_en ?? "",
    descripcion: f.descripcion ?? "",
    descripcionEn: f.descripcion_en ?? "",
    grado: f.grado,
    ponente: f.ponente,
    inicio: `${fecha}T${hora}:00${MX}`,
    fecha: isoToMx(fecha),
    hora,
    duracion: f.duracion,
    umbral: f.umbral,
    flyer: f.flyer_ruta ? almacenUrl(o, f.flyer_ruta) : null,
    modo: f.modo,
    publicado: f.publicado,
    categoria: f.categoria ?? "",
    especie: f.especie ?? null,
  };
};

/* La URL del flyer no necesita credenciales; sin Storage configurado no hay flyer que mostrar. */
const almacenUrl = (o: OpcionesWebinars, ruta: string): string | null => {
  const a = o.flyers !== undefined ? o.flyers : almacenSupabase();
  return a ? a.url(ruta) : null;
};

const filaAAdmin = (f: FilaWebinar, o: OpcionesWebinars): AdminWebinar => {
  const base = filaASummary(f, o);
  return {
    ...base,
    servidor: "",
    clave: "",
    youtube: ytUrl(f.youtube_id),
    grabacion: ytUrl(f.grabacion_id),
    zoom: f.zoom_url ?? "",
    facebook: f.facebook_url ?? "",
    landing: landingBase(o) + f.slug,
    estado: estadoWebinar(base, now().getTime()),
    registrados: f.registrados,
    /* En Facebook Live cuenta los médicos que hicieron clic en "Ver la transmisión en Facebook". */
    asistentes: f.modo === "facebook" ? f.asistentes : null,
  };
};

const filaANext = (f: FilaWebinar, o: OpcionesWebinars): NextWebinar => {
  const { fecha, hora } = horarioMx(f.inicio);
  const [y, m, d] = fecha.split("-").map(Number) as [number, number, number];
  return {
    date: fecha,
    startsAt: `${fecha}T${hora}:00${MX}`,
    dow: DIAS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]!,
    day: String(d),
    month: MESES[m - 1]!,
    year: String(y),
    time: `${hora} Hrs`,
    title: f.titulo,
    sub: f.subtitulo ?? "",
    deg: f.grado,
    speaker: f.ponente,
    img: (f.flyer_ruta && almacenUrl(o, f.flyer_ruta)) || "",
    slug: f.slug,
    modo: f.modo,
  };
};

/* Webinar por slug o alias "proximo"; null si no existe. */
const resolver = async (o: OpcionesWebinars, slug: string): Promise<FilaWebinar | null> =>
  slug === NEXT_SLUG ? repo.proximo(marcaDe(o), now()) : repo.porSlug(marcaDe(o), slug);

const publicoBase = async (o: OpcionesWebinars, slug: string): Promise<FilaWebinar> => {
  const f = await resolver(o, slug);
  if (!f || !f.publicado) throw notFound("Webinar no encontrado");
  return f;
};

const filaAEscribir = (body: WebinarCreateRequest, flyerRuta: string | null): DatosWebinar => ({
  slug: body.slug,
  titulo: body.titulo,
  titulo_en: body.tituloEn,
  subtitulo: body.subtitulo || null,
  subtitulo_en: body.subtituloEn || null,
  descripcion: body.descripcion?.trim() || null,
  descripcion_en: body.descripcionEn?.trim() || null,
  grado: body.grado,
  ponente: body.ponente,
  inicio: inicioUtc(body.fecha, body.hora),
  duracion: body.duracion,
  umbral: body.umbral,
  modo: body.modo,
  youtube_id: body.modo === "youtube" ? youtubeId(body.youtube) : null,
  zoom_url: body.modo === "zoom" ? (body.zoom?.trim() ?? null) : null,
  facebook_url: body.modo === "facebook" ? body.facebook?.trim() || FACEBOOK_KIRON : null,
  grabacion_id: youtubeId(body.grabacion) ?? null,
  flyer_ruta: flyerRuta,
  publicado: body.publicado,
  categoria: body.categoria?.trim() || null,
  especie: body.especie ?? null,
});

/* Constancia: la de todo registrado, haya entrado o no (decisión del 08/12/2026), desde el día siguiente al webinar a las
   8:00 a.m. del centro de México (aclaración del 09/12/2026). */
const statusBase = async (o: OpcionesWebinars, u: string, f: FilaWebinar): Promise<MyWebinarStatus> => {
  const reg = await repo.registro(f.id, u);
  const registrado = !!reg;
  const tardio = !!reg?.tardio;
  return {
    slug: f.slug,
    registrado,
    asistio: false,
    youtube: f.modo === "youtube" ? ytUrl(f.youtube_id) || null : null,
    puntos: 0,
    constancia: registrado ? await constanciaWebinar(u, f.slug, o) : null,
    asistenciaDisponible: o.asistenciaSimulada,
    /* La página de Facebook es pública; aun así la liga se entrega a quien se registró, como en el correo. */
    transmision: registrado && f.modo === "facebook" ? f.facebook_url || FACEBOOK_KIRON : null,
    constanciaDesde: constanciaWebinarDesde(f.inicio).toISOString(),
    tardio,
    vista: tardio ? resumenDe(await repo.vista(f.id, u)) : null,
  };
};

/* ========================= Casos de uso ========================= */

export const nextWebinar = async (o: OpcionesWebinars): Promise<NextWebinar> => {
  if (!usarBase(o)) return db().webinar;
  const f = await repo.proximo(marcaDe(o), now());
  if (!f) throw notFound("No hay webinars programados");
  return filaANext(f, o);
};

export const listWebinars = async (o: OpcionesWebinars): Promise<WebinarSummary[]> => {
  if (usarBase(o)) {
    const fs = await repo.listar(marcaDe(o));
    return fs.filter((f) => f.publicado).map((f) => filaASummary(f, o));
  }
  return [
    nextSummary(),
    ...db()
      .webinarsNuevos.filter((w) => w.publicado)
      .map(toSummary),
  ];
};

export const getWebinar = async (o: OpcionesWebinars, slug: string): Promise<WebinarSummary> =>
  usarBase(o) ? filaASummary(await publicoBase(o, slug), o) : publicWebinar(slug);

export const myWebinar = async (u: string, slug: string, o: OpcionesWebinars): Promise<MyWebinarStatus> => {
  if (usarBase(o)) return statusBase(o, u, await publicoBase(o, slug));
  publicWebinar(slug);
  return statusOf(u, slug, o);
};

/* Registro tardío (decisiones del 23/12/2026): quien no alcanzó a registrarse puede hacerlo con el webinar ya concluido, desde
   Webinars anteriores, si tiene grabación (sin ella, 409). Su constancia se libera al ver el 85 % de la grabación
   (POST .../vista), desde el día siguiente al webinar a las 8:00 a.m. No suma puntos de asistencia. Quien se registró a
   tiempo no cambia: constancia a todo registrado. Con sesión real la emite public.emitir_constancias_webinar. */
export const register = async (u: string, slug: string, o: OpcionesWebinars): Promise<MyWebinarStatus> => {
  if (usarBase(o)) {
    const f = await publicoBase(o, slug);
    if (await repo.registro(f.id, u)) return statusBase(o, u, f);
    const tardio = estadoWebinar(filaASummary(f, o), now().getTime()) === "concluido";
    if (tardio && !f.grabacion_id) throw conflict(REGISTRO_SIN_GRABACION);
    await repo.registrar(f.id, u, tardio);
    return statusBase(o, u, f);
  }
  const w = publicWebinar(slug);
  if (!db().registros.some((r) => r.u === u && r.slug === slug)) {
    const tardio = estadoWebinar(w, now().getTime()) === "concluido";
    if (tardio && !grabacionDemo(slug)) throw conflict(REGISTRO_SIN_GRABACION);
    db().registros.push(tardio ? { u, slug, tardio } : { u, slug });
  }
  return statusOf(u, slug, o);
};

/* Avance de la grabación que manda el reproductor (registro tardío). Lo nuevo se limita al tiempo real entre avisos
   (aplicarAviso); quien se registró a tiempo no necesita medición y su aviso no se guarda. La duración del video se fija
   con el primer aviso y no puede ser menor a un tercio de la duración programada del webinar. */
export const recordView = async (u: string, slug: string, entrada: WebinarVistaRequest, o: OpcionesWebinars): Promise<MyWebinarStatus> => {
  const ahora = now().getTime();
  const validarDuracion = (programada: number) => {
    if (entrada.duracion * 3 < programada * 60) throw badRequest(VISTA_DURACION);
  };
  if (usarBase(o)) {
    const f = await publicoBase(o, slug);
    if (!f.grabacion_id || estadoWebinar(filaASummary(f, o), ahora) !== "concluido") throw conflict(VISTA_SIN_GRABACION);
    const reg = await repo.registro(f.id, u);
    if (!reg) throw conflict(VISTA_SIN_REGISTRO);
    if (reg.tardio) {
      const previo = await repo.vista(f.id, u);
      if (!previo) validarDuracion(f.duracion);
      const avance = aplicarAviso(previo, entrada, ahora);
      if (avance) await repo.guardarVista(f.id, u, avance, segundosVistos(avance.tramos));
    }
    return statusBase(o, u, f);
  }
  const w = publicWebinar(slug);
  if (!grabacionDemo(slug) || estadoWebinar(w, ahora) !== "concluido") throw conflict(VISTA_SIN_GRABACION);
  const reg = db().registros.find((r) => r.u === u && r.slug === slug);
  if (!reg) throw conflict(VISTA_SIN_REGISTRO);
  if (reg.tardio) {
    const previo = vistaDemo(u, slug);
    if (!previo) validarDuracion(w.duracion);
    const avance = aplicarAviso(previo?.avance ?? null, entrada, ahora);
    if (avance && previo) previo.avance = avance;
    else if (avance) db().vistas.push({ u, slug, avance });
  }
  return statusOf(u, slug, o);
};

/* Grabaciones de la Academia (cualquiera con sesión iniciada: médico o admin): publicados, concluidos y con enlace de grabación. */
export const grabaciones = async (o: OpcionesWebinars): Promise<WebinarGrabacion[]> => {
  if (usarBase(o)) return (await repo.grabaciones(marcaDe(o), now())).map((f) => ({ ...filaASummary(f, o), video: f.grabacion_id! }));
  const ahora = now().getTime();
  return db()
    .webinarsNuevos.map((w) => ({ s: toSummary(w), video: youtubeId(w.grabacion) }))
    .filter(({ s, video }) => !!video && estadoWebinar(s, ahora) === "concluido")
    .sort((a, b) => Date.parse(b.s.inicio) - Date.parse(a.s.inicio))
    .map(({ s, video }) => ({ ...s, video: video! }));
};

/* Registra cuando un médico registrado entra a la transmisión en Facebook Live ("Ver la transmisión en Facebook"). */
export const recordStreamAccess = async (u: string, slug: string, o: OpcionesWebinars): Promise<{ ok: true }> => {
  /* Con el webinar concluido no da de alta un registro: el tardío pasa por register (y su constancia exige la vista). */
  if (usarBase(o)) {
    const f = await publicoBase(o, slug);
    if (estadoWebinar(filaASummary(f, o), now().getTime()) === "concluido" && !(await repo.registro(f.id, u))) return { ok: true };
    await repo.registrarAccesoTransmision(f.id, u);
    return { ok: true };
  }
  const w = publicWebinar(slug);
  const s = db();
  const registrado = s.registros.some((r) => r.u === u && r.slug === slug);
  if (!registrado && estadoWebinar(w, now().getTime()) === "concluido") return { ok: true };
  if (!registrado) s.registros.push({ u, slug });
  if (!s.asistencias.some((r) => r.u === u && r.slug === slug)) s.asistencias.push({ u, slug });
  return { ok: true };
};

/* Asistencia: en la plataforma la reporta el reproductor al cumplir el umbral de minutos en vivo (fase 3).
   Solo en demo (asistencia simulada, sin validar la ventana de tiempo). Con sesión real: 409 sin registrar nada. */
export const attend = async (u: string, slug: string, o: OpcionesWebinars): Promise<MyWebinarStatus> => {
  if (usarBase(o)) {
    await publicoBase(o, slug);
    throw conflict(ASISTENCIA_NO_DISPONIBLE);
  }
  const w = publicWebinar(slug);
  if (!o.asistenciaSimulada) throw conflict(ASISTENCIA_NO_DISPONIBLE);
  const s = db();
  if (s.asistencias.some((r) => r.u === u && r.slug === slug)) return statusOf(u, slug, o);
  s.asistencias.push({ u, slug });
  if (!s.registros.some((r) => r.u === u && r.slug === slug)) s.registros.push({ u, slug });
  const puntos = awardRule(u, "webinar", `Asistencia a webinar: ${w.titulo}`);
  issueCertificate(u, "webinar", slug, `Webinar · ${w.titulo}`);
  return statusOf(u, slug, o, puntos);
};

/* ---------- Administración ---------- */

export const adminWebinars = async (o: OpcionesWebinars): Promise<AdminWebinarList> => {
  if (usarBase(o)) {
    const fs = await repo.listar(marcaDe(o));
    return { nuevos: fs.map((f) => filaAAdmin(f, o)), historial: [], cloudflare: false, landingBase: landingBase(o) };
  }
  const s = db();
  const count = (slug: string) => s.asistencias.filter((a) => a.slug === slug).length;
  return {
    nuevos: s.webinarsNuevos.map((w) => toAdmin(w, o)),
    historial: s.historial.map(({ nombres: _n, ...h }) =>
      h.slug === NEXT_SLUG ? { ...h, asistentes: count(NEXT_SLUG) || null, registrados: h.registrados + s.registros.filter((r) => r.slug === NEXT_SLUG).length } : h,
    ),
    cloudflare: true,
    landingBase: landingBase(o),
  };
};

export const attendees = async (slug: string, o: OpcionesWebinars = { asistenciaSimulada: false }): Promise<string[]> => {
  if (usarBase(o)) {
    const f = await repo.porSlug(marcaDe(o), slug);
    if (!f) throw notFound("Webinar no encontrado");
    return (await repo.nombresAsistentes(marcaDe(o), f.id)).map((r) => (r.eliminada ? CUENTA_ELIMINADA : (r.nombre ?? SIN_NOMBRE)));
  }
  const s = db();
  /* Cada fila del historial de ejemplo tiene slug estable en los datos semilla; nunca se busca por título. */
  const h = s.historial.find((x) => x.slug === slug);
  if (!h && !stored(slug)) throw notFound("Webinar no encontrado");
  const propios = await Promise.all(s.asistencias.filter((a) => a.slug === slug).map(async (a) => (await nombreTitular(a.u)) ?? SIN_NOMBRE));
  return [...propios, ...(h?.nombres ?? [])];
};

/* Nombre del perfil de cada médico registrado (nunca el id de la cuenta). */
export const registrados = async (slug: string, o: OpcionesWebinars): Promise<string[]> => {
  if (usarBase(o)) {
    const f = await repo.porSlug(marcaDe(o), slug);
    if (!f) throw notFound("Webinar no encontrado");
    return (await repo.nombresRegistrados(marcaDe(o), f.id)).map((r) => (r.eliminada ? CUENTA_ELIMINADA : (r.nombre ?? SIN_NOMBRE)));
  }
  if (!stored(slug) && slug !== NEXT_SLUG) throw notFound("Webinar no encontrado");
  return Promise.all(
    db()
      .registros.filter((r) => r.slug === slug)
      .map(async (r) => (await nombreTitular(r.u)) ?? SIN_NOMBRE),
  );
};

/* Registrados con datos de contacto para exportar (K-22). Sin base (demo) solo hay nombre. Cuenta eliminada: sin datos. */
export const registradosDatos = async (slug: string, o: OpcionesWebinars): Promise<WebinarRegistradoDatos[]> => {
  if (usarBase(o)) {
    const f = await repo.porSlug(marcaDe(o), slug);
    if (!f) throw notFound("Webinar no encontrado");
    return (await repo.datosRegistrados(marcaDe(o), f.id)).map((r) =>
      r.eliminada
        ? { nombre: CUENTA_ELIMINADA, correo: null, telefono: null, pais: null }
        : { nombre: r.nombre ?? SIN_NOMBRE, correo: r.correo, telefono: r.telefono, pais: r.pais },
    );
  }
  return (await registrados(slug, o)).map((nombre) => ({ nombre, correo: null, telefono: null, pais: null }));
};

export const createWebinar = async (entrada: WebinarCreateRequest, o: OpcionesWebinars = { asistenciaSimulada: true }): Promise<AdminWebinar> => {
  const body = normalizar(entrada);
  validarHorario(body, true);
  if (usarBase(o)) {
    const marca = marcaDe(o);
    if (body.modo === "cloudflare") throw badRequest(CLOUDFLARE_NO_DISPONIBLE);
    if (await repo.porSlug(marca, body.slug)) throw conflict("Ya existe un webinar con esa dirección; cámbiala");
    let ruta: string | null = null;
    if (body.flyer) {
      const f = leerFlyer(body.flyer);
      ruta = rutaFlyer(marca, body.slug, f.tipo);
      await almacen(o).subir(ruta, f);
    }
    try {
      await repo.crear(marca, filaAEscribir(body, ruta));
    } catch (e) {
      /* No dejar el flyer huérfano en Storage si la base rechazó el alta. */
      if (ruta) await almacen(o).borrar(ruta);
      throw e;
    }
    return filaAAdmin((await repo.porSlug(marca, body.slug))!, o);
  }
  const s = db();
  if (body.flyer) leerFlyer(body.flyer);
  if (stored(body.slug) || s.historial.some((h) => h.slug === body.slug)) throw conflict("Ya existe un webinar con esa dirección; cámbiala");
  const w = memoria.guardar(body, null);
  s.webinarsNuevos.unshift(w);
  return toAdmin(w, o);
};

export const updateWebinar = async (slug: string, entrada: WebinarCreateRequest, o: OpcionesWebinars): Promise<AdminWebinar> => {
  const body = normalizar(entrada);
  if (usarBase(o)) {
    const marca = marcaDe(o);
    const f = await repo.porSlug(marca, slug);
    if (!f) throw notFound("Webinar no encontrado");
    const inicio = inicioUtc(body.fecha, body.hora);
    validarHorario(body, Date.parse(inicio) !== Date.parse(f.inicio));
    if (body.modo === "cloudflare") throw badRequest(CLOUDFLARE_NO_DISPONIBLE);
    if (body.slug !== slug) {
      if (f.registrados > 0) throw conflict(SLUG_CON_REGISTROS);
      if (await repo.porSlug(marca, body.slug)) throw conflict("Ya existe un webinar con esa dirección; cámbiala");
    }
    let ruta = f.flyer_ruta;
    let nueva: string | null = null;
    if (body.flyer === null) ruta = null;
    else if (body.flyer) {
      const fl = leerFlyer(body.flyer);
      nueva = rutaFlyer(marca, body.slug, fl.tipo);
      await almacen(o).subir(nueva, fl);
      ruta = nueva;
    }
    try {
      await repo.actualizar(marca, slug, filaAEscribir(body, ruta));
    } catch (e) {
      if (nueva) await almacen(o).borrar(nueva);
      throw e;
    }
    /* El flyer anterior se borra solo cuando la base ya apunta al nuevo (o a ninguno). */
    if (f.flyer_ruta && f.flyer_ruta !== ruta) await almacen(o).borrar(f.flyer_ruta);
    return filaAAdmin((await repo.porSlug(marca, body.slug))!, o);
  }
  const s = db();
  const prev = memoria.storedOrThrow(slug);
  validarHorario(body, `${body.fecha}T${body.hora}` !== `${prev.fecha}T${prev.hora}`);
  if (body.flyer) leerFlyer(body.flyer);
  if (body.slug !== slug) {
    if (s.registros.some((r) => r.slug === slug)) throw conflict(SLUG_CON_REGISTROS);
    if (stored(body.slug) || s.historial.some((h) => h.slug === body.slug)) throw conflict("Ya existe un webinar con esa dirección; cámbiala");
  }
  const w = memoria.guardar(body, prev);
  s.webinarsNuevos[s.webinarsNuevos.indexOf(prev)] = w;
  return toAdmin(w, o);
};

export const setPublicado = async (slug: string, publicado: boolean, o: OpcionesWebinars): Promise<AdminWebinar> => {
  if (usarBase(o)) {
    const marca = marcaDe(o);
    if (!(await repo.porSlug(marca, slug))) throw notFound("Webinar no encontrado");
    await repo.publicar(marca, slug, publicado);
    return filaAAdmin((await repo.porSlug(marca, slug))!, o);
  }
  const w = memoria.storedOrThrow(slug);
  w.publicado = publicado;
  return toAdmin(w, o);
};

export const deleteWebinar = async (slug: string, o: OpcionesWebinars): Promise<void> => {
  if (usarBase(o)) {
    const marca = marcaDe(o);
    const f = await repo.porSlug(marca, slug);
    if (!f) throw notFound("Webinar no encontrado");
    if (!(await repo.borrar(marca, slug))) throw conflict(BORRAR_CON_REGISTROS);
    if (f.flyer_ruta) await almacen(o).borrar(f.flyer_ruta);
    return;
  }
  const s = db();
  const w = memoria.storedOrThrow(slug);
  if (s.registros.some((r) => r.slug === slug)) throw conflict(BORRAR_CON_REGISTROS);
  s.webinarsNuevos.splice(s.webinarsNuevos.indexOf(w), 1);
};
