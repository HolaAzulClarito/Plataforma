/* Webinars y registros en Postgres (20261209000000_webinars.sql). Solo con sesión real y base de datos; el modo demo
   usa el store en memoria (service.ts). SQL directo como kiron_api: todo filtra por marca. */
import { sql } from "drizzle-orm";
import { withDb } from "../../lib/db";
import { conflict } from "../../lib/http";

/* db.execute devuelve un arreglo con postgres-js y { rows } con PGlite. */
const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

export interface FilaWebinar {
  id: string;
  slug: string;
  titulo: string;
  titulo_en: string;
  subtitulo: string | null;
  subtitulo_en: string | null;
  descripcion: string | null;
  descripcion_en: string | null;
  grado: string;
  ponente: string;
  /* ISO 8601 en UTC. */
  inicio: string;
  duracion: number;
  umbral: number;
  modo: "cloudflare" | "youtube" | "zoom" | "facebook";
  youtube_id: string | null;
  /* Privada: solo para el admin (y el correo a los registrados). */
  zoom_url: string | null;
  /* Liga de Facebook Live: la ven el admin y los registrados. */
  facebook_url: string | null;
  grabacion_id: string | null;
  flyer_ruta: string | null;
  publicado: boolean;
  /* K-20. Se leen con to_jsonb para que la consulta no falle si la migración 20261231001000 aún no se aplica. */
  categoria: string | null;
  especie: "perro" | "gato" | "ambos" | null;
  registrados: number;
  asistentes: number;
}

/* Lo que se escribe al crear o editar (todo salvo id y conteos). */
export type DatosWebinar = Omit<FilaWebinar, "id" | "registrados" | "asistentes">;

const esFaltaColumna = (e: unknown): boolean => {
  const c = e as { code?: string; cause?: { code?: string } };
  return c?.code === "42703" || c?.cause?.code === "42703";
};

let tieneColAcceso: boolean | null = null;

const COLUMNAS_CON_ACCESO = sql`w.id, w.slug, w.titulo, w.titulo_en, w.subtitulo, w.subtitulo_en, w.descripcion, w.descripcion_en, w.grado, w.ponente,
  to_char(w.inicio at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as inicio, w.duracion, w.umbral, w.modo,
  w.youtube_id, w.zoom_url, w.facebook_url, w.grabacion_id, w.flyer_ruta, w.publicado,
  to_jsonb(w)->>'categoria' as categoria, to_jsonb(w)->>'especie' as especie,
  (select count(*)::int from public.webinar_registros r where r.webinar_id = w.id) as registrados,
  (select count(*)::int from public.webinar_registros r where r.webinar_id = w.id and r.entro_transmision_en is not null) as asistentes`;

const COLUMNAS_SIN_ACCESO = sql`w.id, w.slug, w.titulo, w.titulo_en, w.subtitulo, w.subtitulo_en, w.descripcion, w.descripcion_en, w.grado, w.ponente,
  to_char(w.inicio at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as inicio, w.duracion, w.umbral, w.modo,
  w.youtube_id, w.zoom_url, w.facebook_url, w.grabacion_id, w.flyer_ruta, w.publicado,
  to_jsonb(w)->>'categoria' as categoria, to_jsonb(w)->>'especie' as especie,
  (select count(*)::int from public.webinar_registros r where r.webinar_id = w.id) as registrados,
  0::int as asistentes`;

const consultarWebinars = async (q: (cols: ReturnType<typeof sql>) => ReturnType<typeof sql>): Promise<FilaWebinar[]> =>
  withDb(async (db) => {
    if (tieneColAcceso !== false) {
      try {
        const res = filas<FilaWebinar>(await db.execute(q(COLUMNAS_CON_ACCESO)));
        tieneColAcceso = true;
        return res;
      } catch (e) {
        if (!esFaltaColumna(e)) throw e;
        tieneColAcceso = false;
      }
    }
    return filas<FilaWebinar>(await db.execute(q(COLUMNAS_SIN_ACCESO)));
  });

/* Unicidad de (marca, slug): la API ya revisa antes, pero dos altas simultáneas pueden chocar. */
const esDuplicado = (e: unknown): boolean => {
  const c = e as { code?: string; cause?: { code?: string } };
  return c?.code === "23505" || c?.cause?.code === "23505";
};
const YA_EXISTE = "Ya existe un webinar con esa dirección; cámbiala";

export async function listar(marca: string): Promise<FilaWebinar[]> {
  return consultarWebinars((cols) => sql`select ${cols} from public.webinars w where w.marca = ${marca} order by w.inicio desc`);
}

export async function porSlug(marca: string, slug: string): Promise<FilaWebinar | null> {
  const [w] = await consultarWebinars((cols) => sql`select ${cols} from public.webinars w where w.marca = ${marca} and w.slug = ${slug}`);
  return w ?? null;
}

/* Siguiente webinar publicado que no ha terminado (el que está en vivo cuenta). */
export async function proximo(marca: string, ahora: Date): Promise<FilaWebinar | null> {
  const [w] = await consultarWebinars(
    (cols) => sql`select ${cols} from public.webinars w
        where w.marca = ${marca} and w.publicado and w.inicio + make_interval(mins => w.duracion) > ${ahora.toISOString()}::timestamptz
        order by w.inicio limit 1`,
  );
  return w ?? null;
}

/* Webinars anteriores con video: publicados, ya concluidos y con grabación; del más reciente al más antiguo. */
export async function grabaciones(marca: string, ahora: Date): Promise<FilaWebinar[]> {
  return consultarWebinars(
    (cols) => sql`select ${cols} from public.webinars w
        where w.marca = ${marca} and w.publicado and w.grabacion_id is not null
          and w.inicio + make_interval(mins => w.duracion) <= ${ahora.toISOString()}::timestamptz
        order by w.inicio desc`,
  );
}

/* Categoría y especie (K-20) van aparte: sin la migración aplicada no se guardan, pero el resto del webinar sí. */
async function guardarClasificacion(marca: string, slug: string, d: DatosWebinar): Promise<void> {
  await withDb(async (db) => {
    try {
      await db.execute(sql`update public.webinars set categoria = ${d.categoria}, especie = ${d.especie} where marca = ${marca} and slug = ${slug}`);
    } catch (e) {
      if (!esFaltaColumna(e)) throw e;
    }
  });
}

export async function crear(marca: string, d: DatosWebinar): Promise<void> {
  try {
    await withDb(async (db) => {
      await db.execute(sql`insert into public.webinars
        (marca, slug, titulo, titulo_en, subtitulo, subtitulo_en, descripcion, descripcion_en, grado, ponente, inicio, duracion, umbral, modo, youtube_id, zoom_url, facebook_url, grabacion_id, flyer_ruta, publicado)
        values (${marca}, ${d.slug}, ${d.titulo}, ${d.titulo_en}, ${d.subtitulo}, ${d.subtitulo_en}, ${d.descripcion}, ${d.descripcion_en}, ${d.grado}, ${d.ponente}, ${d.inicio}::timestamptz,
          ${d.duracion}, ${d.umbral}, ${d.modo}, ${d.youtube_id}, ${d.zoom_url}, ${d.facebook_url}, ${d.grabacion_id}, ${d.flyer_ruta}, ${d.publicado})`);
    });
  } catch (e) {
    if (esDuplicado(e)) throw conflict(YA_EXISTE);
    throw e;
  }
  await guardarClasificacion(marca, d.slug, d);
}

/* Reemplaza los datos del webinar `slug` (que puede cambiar a d.slug). */
export async function actualizar(marca: string, slug: string, d: DatosWebinar): Promise<void> {
  try {
    await withDb(async (db) => {
      await db.execute(sql`update public.webinars set
        slug = ${d.slug}, titulo = ${d.titulo}, titulo_en = ${d.titulo_en}, subtitulo = ${d.subtitulo}, subtitulo_en = ${d.subtitulo_en},
        descripcion = ${d.descripcion}, descripcion_en = ${d.descripcion_en},
        grado = ${d.grado}, ponente = ${d.ponente}, inicio = ${d.inicio}::timestamptz, duracion = ${d.duracion}, umbral = ${d.umbral},
        modo = ${d.modo}, youtube_id = ${d.youtube_id}, zoom_url = ${d.zoom_url}, facebook_url = ${d.facebook_url}, grabacion_id = ${d.grabacion_id}, flyer_ruta = ${d.flyer_ruta}, publicado = ${d.publicado}
        where marca = ${marca} and slug = ${slug}`);
    });
  } catch (e) {
    if (esDuplicado(e)) throw conflict(YA_EXISTE);
    throw e;
  }
  await guardarClasificacion(marca, d.slug, d);
}

export async function publicar(marca: string, slug: string, publicado: boolean): Promise<void> {
  await withDb(async (db) => {
    await db.execute(sql`update public.webinars set publicado = ${publicado} where marca = ${marca} and slug = ${slug}`);
  });
}

/* Borra solo si nadie se ha registrado. Devuelve false si tenía registros (no borra nada). */
export async function borrar(marca: string, slug: string): Promise<boolean> {
  const [r] = await withDb(async (db) =>
    filas<{ n: number }>(
      await db.execute(sql`with borrado as (
          delete from public.webinars w where w.marca = ${marca} and w.slug = ${slug}
            and not exists (select 1 from public.webinar_registros r where r.webinar_id = w.id)
          returning 1)
        select count(*)::int as n from borrado`),
    ),
  );
  return (r?.n ?? 0) > 0;
}

/* Idempotente. */
/* tardio: el registro se hace con el webinar ya concluido (20261231001300_webinar_vista_tardia.sql). Sin esa migración
   el registro se guarda sin la marca y la base emite la constancia como a cualquier registrado. */
let tieneColTardio: boolean | null = null;

export async function registrar(webinarId: string, cuentaId: string, tardio = false): Promise<void> {
  await withDb(async (db) => {
    if (tieneColTardio !== false) {
      try {
        await db.execute(sql`insert into public.webinar_registros (webinar_id, cuenta_id, tardio)
          values (${webinarId}::uuid, ${cuentaId}::uuid, ${tardio}) on conflict do nothing`);
        tieneColTardio = true;
        return;
      } catch (e) {
        if (!esFaltaColumna(e)) throw e;
        tieneColTardio = false;
      }
    }
    await db.execute(sql`insert into public.webinar_registros (webinar_id, cuenta_id) values (${webinarId}::uuid, ${cuentaId}::uuid) on conflict do nothing`);
  });
}

/* Registro de la cuenta: null = no está registrada. to_jsonb para no fallar sin la columna tardio. */
export async function registro(webinarId: string, cuentaId: string): Promise<{ tardio: boolean } | null> {
  const [r] = await withDb(async (db) =>
    filas<{ tardio: boolean }>(
      await db.execute(sql`select coalesce((to_jsonb(r)->>'tardio')::boolean, false) as tardio from public.webinar_registros r
        where r.webinar_id = ${webinarId}::uuid and r.cuenta_id = ${cuentaId}::uuid`),
    ),
  );
  return r ? { tardio: !!r.tardio } : null;
}

/* Avance de la grabación (public.webinar_vistas). Sin la migración, no hay avance que leer ni guardar. */
const esFaltaTabla = (e: unknown): boolean => {
  const c = e as { code?: string; cause?: { code?: string } };
  return c?.code === "42P01" || c?.cause?.code === "42P01";
};

export interface FilaVista {
  tramos: [number, number][];
  duracion: number;
  /* ms desde epoch. */
  ultimoAviso: number;
}

export async function vista(webinarId: string, cuentaId: string): Promise<FilaVista | null> {
  return withDb(async (db) => {
    try {
      const [r] = filas<{ tramos: [number, number][] | string; duracion: number; ultimo: string }>(
        await db.execute(sql`select tramos, duracion, to_char(ultimo_aviso at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as ultimo
          from public.webinar_vistas where webinar_id = ${webinarId}::uuid and cuenta_id = ${cuentaId}::uuid`),
      );
      if (!r) return null;
      const tramos = typeof r.tramos === "string" ? (JSON.parse(r.tramos) as [number, number][]) : r.tramos;
      return { tramos, duracion: r.duracion, ultimoAviso: Date.parse(r.ultimo) };
    } catch (e) {
      if (esFaltaTabla(e)) return null;
      throw e;
    }
  });
}

/* Guarda el avance ya fusionado y limitado por la API. false = la tabla aún no existe. */
export async function guardarVista(webinarId: string, cuentaId: string, v: FilaVista, segundos: number): Promise<boolean> {
  return withDb(async (db) => {
    try {
      const tramos = JSON.stringify(v.tramos);
      const ultimo = new Date(v.ultimoAviso).toISOString();
      await db.execute(sql`insert into public.webinar_vistas (webinar_id, cuenta_id, tramos, segundos, duracion, ultimo_aviso)
        values (${webinarId}::uuid, ${cuentaId}::uuid, ${tramos}::jsonb, ${segundos}, ${v.duracion}, ${ultimo}::timestamptz)
        on conflict (webinar_id, cuenta_id) do update
          set tramos = excluded.tramos, segundos = excluded.segundos, ultimo_aviso = excluded.ultimo_aviso`);
      return true;
    } catch (e) {
      if (esFaltaTabla(e)) return false;
      throw e;
    }
  });
}

/* Nombre del perfil de cada registrado en esta marca, por orden de registro. nombre null = sin nombre en su perfil;
   eliminada = la cuenta se borró (H-024). */
export async function nombresRegistrados(marca: string, webinarId: string): Promise<{ nombre: string | null; eliminada: boolean }[]> {
  return withDb(async (db) =>
    filas<{ nombre: string | null; eliminada: boolean }>(
      await db.execute(sql`select p.nombre, r.cuenta_id is null as eliminada from public.webinar_registros r
        left join public.perfiles p on p.cuenta_id = r.cuenta_id and p.marca = ${marca}
        where r.webinar_id = ${webinarId}::uuid order by r.registrado_en, r.id`),
    ),
  );
}

/* Registrados con nombre, correo, teléfono y país (K-22). Por la función security definer: kiron_api no lee auth.users. */
export async function datosRegistrados(
  marca: string,
  webinarId: string,
): Promise<{ nombre: string | null; correo: string | null; telefono: string | null; pais: string | null; eliminada: boolean }[]> {
  return withDb(async (db) =>
    filas<{ nombre: string | null; correo: string | null; telefono: string | null; pais: string | null; eliminada: boolean }>(
      await db.execute(sql`select nombre, correo, telefono, pais, eliminada from public.admin_webinar_registrados(${marca}, ${webinarId}::uuid)`),
    ),
  );
}

/* Registra que el médico hizo clic en "Ver la transmisión en Facebook" (idempotente por cuenta). */
export async function registrarAccesoTransmision(webinarId: string, cuentaId: string): Promise<void> {
  if (tieneColAcceso === false) return;
  await withDb(async (db) => {
    try {
      await db.execute(sql`insert into public.webinar_registros (webinar_id, cuenta_id, entro_transmision_en)
        values (${webinarId}::uuid, ${cuentaId}::uuid, now())
        on conflict (webinar_id, cuenta_id) do update
          set entro_transmision_en = coalesce(public.webinar_registros.entro_transmision_en, now())`);
      tieneColAcceso = true;
    } catch (e) {
      if (!esFaltaColumna(e)) throw e;
      tieneColAcceso = false;
    }
  });
}

/* Nombres de quienes entraron a la transmisión en vivo (Facebook Live). */
export async function nombresAsistentes(marca: string, webinarId: string): Promise<{ nombre: string | null; eliminada: boolean }[]> {
  if (tieneColAcceso === false) return [];
  return withDb(async (db) => {
    try {
      const res = filas<{ nombre: string | null; eliminada: boolean }>(
        await db.execute(sql`select p.nombre, r.cuenta_id is null as eliminada from public.webinar_registros r
          left join public.perfiles p on p.cuenta_id = r.cuenta_id and p.marca = ${marca}
          where r.webinar_id = ${webinarId}::uuid and r.entro_transmision_en is not null
          order by r.entro_transmision_en, r.id`),
      );
      tieneColAcceso = true;
      return res;
    } catch (e) {
      if (!esFaltaColumna(e)) throw e;
      tieneColAcceso = false;
      return [];
    }
  });
}
