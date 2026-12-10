#!/usr/bin/env node
/**
 * Sube a la plataforma el historial de WordPress de las cuentas ya migradas (decisión del 10/12/2026): registros a
 * webinars y constancias. Se corre después de crear-cuentas.mjs; solo toma personas con cuenta_id en legado.usuarios.
 *
 *   1. Cursos: llena legado.mapa_cursos (curso de Tutor -> slug de la plataforma) con MAPA_CURSOS, revisado a mano.
 *   2. Webinars: cruza cada webinar de WordPress con public.webinars (cruzarWebinars). Los registros de los webinars
 *      cruzados pasan a public.webinar_registros. Los de webinars que no están en la plataforma no se suben: siguen en
 *      legado.registros_webinar.
 *   3. Constancias de webinar:
 *      - Webinar cruzado: las emite la plataforma con su regla de siempre (public.emitir_constancias_webinar: todo
 *        registrado a un webinar concluido recibe la suya, decisión del 08/12/2026). Así no hay una migrada y otra
 *        emitida del mismo webinar.
 *      - Webinar que no está en la plataforma: la constancia que la persona tenía en WordPress (tiene_constancia_hoy)
 *        se migra con folio nuevo KI-AAAA-NNNNNN (Tutor no daba folio a las de webinar) y el año del webinar.
 *      - Se omiten los eventos de prueba de WordPress (WEBINARS_DE_PRUEBA).
 *      - Cada constancia de webinar lleva su diseño original (webinar_<id de WordPress>): el webinar cruzado lo guarda en
 *        public.webinars.plantilla_constancia y la emisión lo copia; las migradas lo llevan directo.
 *   4. Constancias de cursos: cada una con su folio de Tutor (cert_hash), sin cambios, para que los enlaces de
 *      verificación sigan sirviendo. Las dobles de WordPress se conservan (decisión 0.4 del plan de migración).
 *
 * El progreso de los cursos (inscripciones, lecciones y exámenes) no se sube: la academia todavía no guarda en la base.
 * Sigue en legado.
 *
 * Idempotente: se puede volver a correr y solo agrega lo que falte. Todo va en una transacción; con --simular se
 * deshace al final y solo informa los conteos.
 * Nunca imprime correos, nombres ni folios: solo conteos.
 *
 * Uso (desde la raíz; DATABASE_URL = conexión directa 5432 con el usuario postgres):
 *   DATABASE_URL=... npm run migracion:progreso -- [marca] [--simular] [--produccion=<ref>]
 * Sale con 0 si todo salió bien y con 2 si la guarda, la conexión o una consulta lo impiden.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL, URL } from "node:url";
import { GuardaError, opcion, verificarProyecto } from "./guarda.mjs";

/* Curso de Tutor (wp_id) -> curso de la plataforma (apps/api/src/data/real/cursos.json). Revisado el 10/12/2026.
   Los cursos de Tutor sin pareja (17991 Oftalmología veterinaria, 16505 Dermatología y Parasitología) conservan su
   slug y su título de WordPress en la constancia. */
export const MAPA_CURSOS = {
  kiron: [
    { wp: 34748, slug: "oftalmologia", tipo: "curso" },
    { wp: 34778, slug: "dermatoendocrino", tipo: "curso" },
    { wp: 34745, slug: "diplomado-integral", tipo: "diplomado" },
    { wp: 31539, slug: "inmunologia", tipo: "curso" },
    { wp: 32532, slug: "inmunologia-felino", tipo: "curso" },
    { wp: 33265, slug: "inmunologia-canino", tipo: "curso" },
    { wp: 34105, slug: "diplomado-inmunologia", tipo: "diplomado" },
    { wp: 29157, slug: "kiroftal-2", tipo: "curso" },
    { wp: 28183, slug: "odontologia", tipo: "curso" },
    { wp: 25768, slug: "simposio-parasitologia-cardiologia", tipo: "curso" },
    /* Versión anterior del simposio, en la papelera de WordPress (una constancia emitida). */
    { wp: 25752, slug: "simposio-parasitologia-cardiologia", tipo: "curso" },
    { wp: 21432, slug: "jornadas-cardiologia", tipo: "curso" },
    { wp: 18554, slug: "parasitologia-practica", tipo: "curso" },
  ],
};

/* Eventos de prueba de WordPress: ni sus registros ni sus constancias se suben. */
export const WEBINARS_DE_PRUEBA = { kiron: [24911, 24904, 24917] };

/* Los slugs de la plataforma se cortaron a 60 caracteres al importar los webinars (importar-webinars.mjs). */
export const SLUG_MAX = 60;
export const recortarSlug = (s) =>
  String(s ?? "")
    .slice(0, SLUG_MAX)
    .replace(/-+$/, "");

const diaMx = (d) => (d ? new Date(d).toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" }) : null);

/* Cruza los webinars de WordPress con los de la plataforma por slug (recortado a 60). Si varios de WordPress caen en
   el mismo de la plataforma (un webinar repetido), solo cuenta el del mismo día. Devuelve [{ wp_id, webinar_id }]. */
export function cruzarWebinars(legado, plataforma, deprueba = []) {
  const porSlug = new Map(plataforma.map((p) => [p.slug, p]));
  const candidatos = new Map();
  for (const l of legado) {
    if (deprueba.includes(Number(l.wp_id))) continue;
    const p = porSlug.get(recortarSlug(l.slug));
    if (!p) continue;
    const lista = candidatos.get(p.id) ?? [];
    lista.push(l);
    candidatos.set(p.id, lista);
  }
  const cruce = [];
  for (const [id, lista] of candidatos) {
    const p = plataforma.find((x) => x.id === id);
    const elegidos = lista.length === 1 ? lista : lista.filter((l) => diaMx(l.inicio) === diaMx(p.inicio));
    if (elegidos.length === 1) cruce.push({ wp_id: Number(elegidos[0].wp_id), webinar_id: id });
  }
  return cruce;
}

/* Consultas con parámetros posicionales: las mismas para postgres.js (sql.unsafe) y PGlite (pruebas). */
export const CONSULTAS = {
  webinarsLegado: `select wp_id, slug, inicio from legado.webinars where marca = $1`,
  webinarsPlataforma: `select id, slug, inicio from public.webinars where marca = $1`,

  mapaCursos: `
    insert into legado.mapa_cursos (marca, curso_wp_id, slug)
    select $1, m.wp, m.slug from jsonb_to_recordset($2::text::jsonb) as m(wp bigint, slug text)
    on conflict (marca, curso_wp_id) do update set slug = excluded.slug`,

  registros: `
    with cruce as (select * from jsonb_to_recordset($2::text::jsonb) as m(wp_id bigint, webinar_id uuid))
    insert into public.webinar_registros (webinar_id, cuenta_id, registrado_en)
    select distinct on (c.webinar_id, u.cuenta_id) c.webinar_id, u.cuenta_id, coalesce(r.registrado_en, now())
      from legado.registros_webinar r
      join cruce c on c.wp_id = r.webinar_wp_id
      join legado.usuarios u on u.marca = r.marca and u.wp_id = r.usuario_wp_id and u.cuenta_id is not null
     where r.marca = $1
     order by c.webinar_id, u.cuenta_id, r.registrado_en
    on conflict (webinar_id, cuenta_id) do nothing`,

  /* Registros que se quedan en legado: de webinars fuera de la plataforma o de personas sin cuenta. */
  registrosFuera: `
    with cruce as (select * from jsonb_to_recordset($2::text::jsonb) as m(wp_id bigint, webinar_id uuid))
    select count(*) filter (where c.wp_id is null)::int as sin_webinar,
           count(*) filter (where c.wp_id is not null and u.cuenta_id is null)::int as sin_cuenta
      from legado.registros_webinar r
      left join cruce c on c.wp_id = r.webinar_wp_id
      left join legado.usuarios u on u.marca = r.marca and u.wp_id = r.usuario_wp_id
     where r.marca = $1`,

  constanciasWebinarFuera: `
    with cruce as (select * from jsonb_to_recordset($2::text::jsonb) as m(wp_id bigint, webinar_id uuid)),
    pendientes as (
      select distinct on (u.cuenta_id, w.wp_id)
             u.cuenta_id, coalesce(w.slug, 'wp-' || w.wp_id) as ref,
             btrim(replace(w.titulo, '&amp;', '&'), ' "“”') as titulo,
             (coalesce(w.inicio, r.registrado_en) at time zone 'America/Mexico_City')::date as fecha,
             case when nullif(btrim(w.plantilla_constancia), '') is not null then 'webinar_' || w.wp_id end as plantilla
        from legado.registros_webinar r
        join legado.webinars w on w.marca = r.marca and w.wp_id = r.webinar_wp_id
        join legado.usuarios u on u.marca = r.marca and u.wp_id = r.usuario_wp_id and u.cuenta_id is not null
       where r.marca = $1 and r.tiene_constancia_hoy
         and not exists (select 1 from cruce c where c.wp_id = w.wp_id)
         and w.wp_id not in (select x::bigint from jsonb_array_elements_text($3::text::jsonb) x)
         and coalesce(w.inicio, r.registrado_en) is not null
       order by u.cuenta_id, w.wp_id, r.registrado_en
    )
    insert into public.constancias (folio, cuenta_id, marca, tipo, ref, titulo, fecha, origen, plantilla)
    select 'KI-' || to_char(p.fecha, 'YYYY') || '-' || lpad(nextval('public.constancias_folio_seq')::text, 6, '0'),
           p.cuenta_id, $1, 'webinar', p.ref, p.titulo, p.fecha, 'migrada', p.plantilla
      from pendientes p
     where not exists (select 1 from public.constancias k
                        where k.cuenta_id = p.cuenta_id and k.tipo = 'webinar' and k.ref = p.ref and k.origen = 'migrada')
     order by p.fecha, p.cuenta_id`,

  constanciasCursos: `
    with mapa as (select * from jsonb_to_recordset($2::text::jsonb) as m(wp bigint, slug text, tipo text, titulo text))
    insert into public.constancias (folio, cuenta_id, marca, tipo, ref, titulo, fecha, origen, plantilla)
    select lower(k.folio), u.cuenta_id, $1, coalesce(m.tipo, 'curso'), coalesce(m.slug, cu.slug, 'wp-' || k.curso_wp_id),
           coalesce(m.titulo, btrim(cu.titulo)), (k.emitida_en at time zone 'America/Mexico_City')::date, 'migrada', nullif(btrim(k.plantilla_wp), '')
      from legado.constancias_cursos k
      join legado.usuarios u on u.marca = k.marca and u.wp_id = k.usuario_wp_id and u.cuenta_id is not null
      left join mapa m on m.wp = k.curso_wp_id
      left join legado.cursos cu on cu.marca = k.marca and cu.wp_id = k.curso_wp_id
     where k.marca = $1 and k.emitida_en is not null
    on conflict (folio) do update set cuenta_id = coalesce(public.constancias.cuenta_id, excluded.cuenta_id)
      where public.constancias.cuenta_id is null`,

  constanciasCursosFuera: `
    select count(*)::int as n
      from legado.constancias_cursos k
     where k.marca = $1
       and not exists (select 1 from public.constancias c where c.folio = lower(k.folio))`,

  /* Diseño original de cada webinar cruzado (fondo de WordPress): lo copia la emisión a sus constancias. */
  plantillaWebinars: `
    with cruce as (select * from jsonb_to_recordset($2::text::jsonb) as m(wp_id bigint, webinar_id uuid))
    update public.webinars w set plantilla_constancia = 'webinar_' || c.wp_id
      from cruce c
      join legado.webinars lw on lw.marca = $1 and lw.wp_id = c.wp_id
     where w.id = c.webinar_id and w.marca = $1 and w.plantilla_constancia is null
       and nullif(btrim(lw.plantilla_constancia), '') is not null`,

  /* Constancias que ya estaban sin diseño o con la clave vieja: las de webinar emitidas antes de cargar los diseños y las
     migradas con el nombre del archivo de fondo (15567.png). Solo llena lo que falta. */
  plantillasAnteriores: `
    with migradas as (
      update public.constancias c set plantilla = 'webinar_' || substring(c.plantilla from '^([0-9]+)[.]png$')
       where c.marca = $1 and c.tipo = 'webinar' and c.origen = 'migrada' and c.plantilla ~ '^[0-9]+[.]png$'
      returning 1
    ), emitidas as (
      update public.constancias c set plantilla = w.plantilla_constancia
        from public.webinars w
       where c.marca = $1 and c.tipo = 'webinar' and c.origen = 'webinar' and c.plantilla is null
         and w.marca = c.marca and w.slug = c.ref and w.plantilla_constancia is not null
      returning 1
    )
    select (select count(*) from migradas)::int + (select count(*) from emitidas)::int as n`,

  /* Constancias de los webinars cruzados: la regla de la plataforma, para cada cuenta con registros. */
  emitir: `
    select coalesce(sum(public.emitir_constancias_webinar($1, x.cuenta_id, $2::timestamptz)), 0)::int as n
      from (select distinct r.cuenta_id
              from public.webinar_registros r
              join public.webinars w on w.id = r.webinar_id
             where w.marca = $1 and r.cuenta_id is not null) x`,
};

const filas = (r) => (Array.isArray(r) ? r : (r?.rows ?? []));
const cuenta = (r) => (Array.isArray(r) ? (r.count ?? r.length) : (r?.affectedRows ?? r?.rows?.length ?? 0));

/* Títulos de la plataforma para los cursos del mapa. */
export function cursosDeLaPlataforma(ruta = new URL("../../apps/api/src/data/real/cursos.json", import.meta.url)) {
  const datos = JSON.parse(readFileSync(ruta, "utf8"));
  return new Map((Array.isArray(datos) ? datos : datos.cursos).map((c) => [c.slug, c.title]));
}

/**
 * @param o.ejecutar (texto, params) -> resultado de la consulta (filas, o { rows, affectedRows } con PGlite).
 * @param o.ahora    reloj para emitir las constancias de webinar (las pruebas lo fijan).
 */
export async function subirProgreso({ ejecutar, marca = "kiron", ahora = new Date(), titulos = cursosDeLaPlataforma(), log = console.log }) {
  const mapa = (MAPA_CURSOS[marca] ?? []).map((m) => ({ ...m, titulo: titulos.get(m.slug) ?? null }));
  const deprueba = WEBINARS_DE_PRUEBA[marca] ?? [];

  await ejecutar(CONSULTAS.mapaCursos, [marca, JSON.stringify(mapa)]);

  const legado = filas(await ejecutar(CONSULTAS.webinarsLegado, [marca]));
  const plataforma = filas(await ejecutar(CONSULTAS.webinarsPlataforma, [marca]));
  const cruce = cruzarWebinars(legado, plataforma, deprueba);
  const jsonCruce = JSON.stringify(cruce);
  log(`Webinars: ${cruce.length} de ${legado.length} de WordPress están en la plataforma (${deprueba.length} de prueba omitidos).`);

  const registros = cuenta(await ejecutar(CONSULTAS.registros, [marca, jsonCruce]));
  const [fuera] = filas(await ejecutar(CONSULTAS.registrosFuera, [marca, jsonCruce]));
  log(`Registros a webinars: ${registros} nuevos. Se quedan en legado ${fuera.sin_webinar} de webinars fuera de la plataforma y ${fuera.sin_cuenta} sin cuenta.`);

  const conDiseno = cuenta(await ejecutar(CONSULTAS.plantillaWebinars, [marca, jsonCruce]));
  log(`Webinars de la plataforma con su diseño de constancia de WordPress: ${conDiseno}.`);

  const emitidas = filas(await ejecutar(CONSULTAS.emitir, [marca, ahora.toISOString()]))[0]?.n ?? 0;
  log(`Constancias de webinars de la plataforma: ${emitidas} emitidas con la regla de la plataforma.`);

  const migradasWebinar = cuenta(await ejecutar(CONSULTAS.constanciasWebinarFuera, [marca, jsonCruce, JSON.stringify(deprueba)]));
  log(`Constancias de webinars fuera de la plataforma: ${migradasWebinar} migradas con folio nuevo.`);

  const migradasCursos = cuenta(await ejecutar(CONSULTAS.constanciasCursos, [marca, JSON.stringify(mapa)]));
  const [cursosFuera] = filas(await ejecutar(CONSULTAS.constanciasCursosFuera, [marca]));
  log(`Constancias de cursos: ${migradasCursos} migradas con su folio de WordPress; ${cursosFuera.n} siguen sin cuenta.`);

  const disenos = filas(await ejecutar(CONSULTAS.plantillasAnteriores, [marca]))[0]?.n ?? 0;
  if (disenos) log(`Constancias anteriores con su diseño asignado: ${disenos}.`);

  return { conDiseno, disenosAsignados: disenos, webinarsCruzados: cruce.length, registros, registrosFuera: fuera, emitidas, migradasWebinar, migradasCursos, cursosSinCuenta: cursosFuera.n };
}

/* ---------- Línea de comandos ---------- */
class Simulacion extends Error {}

async function main() {
  const args = process.argv.slice(2);
  const marca = args.find((a) => !a.startsWith("--")) ?? "kiron";
  const simular = args.includes("--simular");
  const produccion = opcion(args, "produccion");

  try {
    verificarProyecto({ databaseUrl: process.env.DATABASE_URL, supabaseUrl: process.env.SUPABASE_URL ?? null, produccion });
  } catch (e) {
    console.error(e instanceof GuardaError ? e.message : "Configuración inválida.");
    process.exit(2);
  }

  const { default: postgres } = await import("postgres");
  const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
  let codigo = 0;
  try {
    await sql.begin(async (tx) => {
      await subirProgreso({ ejecutar: (texto, params) => tx.unsafe(texto, params), marca });
      if (simular) throw new Simulacion();
    });
  } catch (e) {
    if (e instanceof Simulacion) console.log("Simulación: no se guardó nada.");
    else {
      console.error("Falló la conexión o una consulta (sin detalles para no exponer datos).");
      codigo = 2;
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
  process.exit(codigo);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
