#!/usr/bin/env node
/**
 * Prepara de forma reproducible e idempotente los 4 usuarios de prueba por escenario de curso (K-07)
 * y el usuario limpio para grabar tutoriales de video (K-28) en el ambiente de pruebas de Supabase.
 *
 * Funciona tanto con el rol de la API (kiron_api, el de apps/api/.env) como con postgres:
 *   - Cuentas de Auth: vía Supabase Auth Admin API (createUser / listUsers / updateUserById).
 *   - Perfiles: vía public.admin_alta_usuario + UPDATE permitido a kiron_api.
 *   - Avance, inscripciones e intentos: vía public.academia_registros.
 *   - Constancias: vía public.emitir_constancia_curso y public.emitir_constancias_webinar.
 *
 * Escenarios que crea/restaura:
 *   - escenario.a@kiron.test    (K-07 A): inscrito, avance parcial (~30 % de lecciones completadas).
 *   - escenario.b@kiron.test    (K-07 B): inscrito, 100 % de lecciones completadas, examen habilitado + 1 intento REPROBADO (50 %).
 *   - escenario.c@kiron.test    (K-07 C): inscrito, 100 % completado, examen APROBADO (95 %) y constancia de curso emitida.
 *   - escenario.d@kiron.test    (K-07 D): constancias de curso, webinar concluido (y diplomado si existe) en /panel/constancias.
 *   - tutoriales.video@kiron.test (K-28): inscrito con 0 % de avance, limpio para grabar tutoriales de video.
 *
 * Seguridad:
 *   - Usa guarda.mjs: por defecto SOLO corre contra el proyecto de PRUEBAS de Supabase y solo correos .test.
 *   - Nunca contiene contraseñas fijas: exige QA_PASSWORD o --password=... (mínimo 8 caracteres).
 *   - Soporta --simular (dry-run sin escribir en Supabase).
 *
 * Uso (desde la raíz del repositorio):
 *   $env:QA_PASSWORD = "<tu-clave-min-8>"; npx tsx --env-file=apps/api/.env scripts/qa/preparar-escenarios-curso.mjs kiron
 */
import { pathToFileURL } from "node:url";
import { GuardaError, opcion, verificarCorreos, verificarProyecto } from "../migracion/guarda.mjs";

export const MARCAS = ["kiron", "petspharma", "vetspharma"];

export const ESCENARIOS_QA = [
  {
    clave: "A",
    correo: "escenario.a@kiron.test",
    nombre: "MVZ Escenario A Avance Parcial",
    siglas: "MVZ",
    descripcion: "Avance parcial (~30 %) listo para seguir marcando «Lección completa»",
  },
  {
    clave: "B",
    correo: "escenario.b@kiron.test",
    nombre: "MVZ Escenario B Examen Habilitado",
    siglas: "MVZ",
    descripcion: "100 % de clases vistas, examen habilitado y 1 intento reprobado (50 %)",
  },
  {
    clave: "C",
    correo: "escenario.c@kiron.test",
    nombre: "MVZ Escenario C Aprobado Constancia",
    siglas: "MVZ",
    descripcion: "100 % de clases vistas, examen aprobado (95 %) y constancia emitida",
  },
  {
    clave: "D",
    correo: "escenario.d@kiron.test",
    nombre: "MVZ Escenario D Panel Constancias",
    siglas: "MVZ",
    descripcion: "Panel con constancias de webinars, cursos (y diplomado si existe)",
  },
  {
    clave: "TUTORIAL",
    correo: "tutoriales.video@kiron.test",
    nombre: "MVZ Tutoriales Kirón",
    siglas: "MVZ",
    descripcion: "Usuario limpio (0 % de avance) para grabar tutoriales de video (K-28)",
  },
];

const fechaMx = (d) =>
  new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);

const fechaIsoMx = (d) => d.toLocaleDateString("en-CA", { timeZone: "America/Mexico_City" });

export function contarLecciones(modulos) {
  if (!Array.isArray(modulos)) return 0;
  return modulos.reduce((acc, m) => acc + (Array.isArray(m?.lecciones) ? m.lecciones.length : 0), 0);
}

export const CONSULTAS = {
  cursosPublicados: `
    select slug, titulo, tipo, modulos, examen
      from public.academia_cursos
     where marca = $1 and estado = 'publicado'
     order by orden asc, creado_en desc`,
  webinarConcluido: `
    select id::text as id, slug, titulo
      from public.webinars
     where marca = $1 and publicado = true
       and inicio + make_interval(mins => duracion) <= $2::timestamptz
     order by inicio desc
     limit 1`,
  crearWebinarConcluidoRespaldo: `
    insert into public.webinars (marca, slug, titulo, titulo_en, grado, ponente, inicio, duracion, umbral, modo, youtube_id, publicado)
    values ($1, 'webinar-qa-muestra', 'Webinar de muestra Kirón (QA)', 'Sample QA Webinar', 'MVZ', 'Ponente Kirón',
            ($2::timestamptz - interval '7 days'), 90, 45, 'youtube', 'abcdefghijk', true)
    on conflict (marca, slug) do update set publicado = true
    returning id::text as id, slug, titulo`,
  altaPerfilAdmin: `
    select public.admin_alta_usuario($1::text, $2::text, $3::text, null::text, $4::text) as resultado`,
  actualizarPerfil: `
    update public.perfiles
       set nombre = $3,
           nivel = 'medico_veterinario',
           siglas = $4,
           perfil_completo = true,
           nombre_confirmado = true
     where cuenta_id = $1::uuid and marca = $2`,
  actualizarPerfilSinConfirmado: `
    update public.perfiles
       set nombre = $3,
           nivel = 'medico_veterinario',
           siglas = $4,
           perfil_completo = true
     where cuenta_id = $1::uuid and marca = $2`,
  cuentaPorCorreoMarca: `
    select cuenta_id::text as id
      from public.admin_personas($1::text, '{}'::uuid[], array[$2::text])
     limit 1`,
  maxIdColeccion: `
    select coalesce(max((datos->>'id')::int), 0)::int as n
      from public.academia_registros
     where marca = $1 and coleccion = $2`,
  limpiarRegistrosCuenta: `
    delete from public.academia_registros
     where marca = $1 and cuenta_id = $2::uuid and coleccion in ('inscripciones', 'avance', 'intentos', 'solicitudes', 'extra')`,
  upsertRegistro: `
    insert into public.academia_registros (marca, coleccion, clave, cuenta_id, datos)
    values ($1, $2, $3, $4::uuid, $5::text::jsonb)
    on conflict (marca, coleccion, clave) do update
       set datos = excluded.datos,
           cuenta_id = excluded.cuenta_id,
           actualizado_en = now()`,
  emitirConstanciaCurso: `
    select folio, plantilla, fecha
      from public.emitir_constancia_curso($1::text, $2::uuid, $3::text, $4::text, $5::text, $6::timestamptz)`,
  registrarWebinar: `
    insert into public.webinar_registros (webinar_id, cuenta_id, registrado_en)
    values ($1::uuid, $2::uuid, $3::timestamptz)
    on conflict (webinar_id, cuenta_id) do nothing`,
  emitirConstanciasWebinar: `
    select public.emitir_constancias_webinar($1::text, $2::uuid, $3::timestamptz) as nuevas`,
  constanciasCuenta: `
    select folio, tipo, ref, titulo
      from public.constancias
     where marca = $1 and cuenta_id = $2::uuid
     order by creada_en asc`,
};

const esColumnaFaltante = (err) => err?.code === "42703" || err?.cause?.code === "42703";

export const repositorioQa = (ejecutar) => ({
  cursosPublicados: (marca) => ejecutar(CONSULTAS.cursosPublicados, [marca]),
  webinarConcluido: async (marca, ahoraIso) => (await ejecutar(CONSULTAS.webinarConcluido, [marca, ahoraIso]))[0] ?? null,
  crearWebinarConcluidoRespaldo: async (marca, ahoraIso) =>
    (await ejecutar(CONSULTAS.crearWebinarConcluidoRespaldo, [marca, ahoraIso]))[0] ?? null,
  cuentaPorCorreoMarca: async (marca, correo) => (await ejecutar(CONSULTAS.cuentaPorCorreoMarca, [marca, correo]))[0]?.id ?? null,
  asegurarPerfil: async (cuentaId, marca, correo, nombre, siglas) => {
    await ejecutar(CONSULTAS.altaPerfilAdmin, [marca, correo, nombre, siglas]);
    try {
      await ejecutar(CONSULTAS.actualizarPerfil, [cuentaId, marca, nombre, siglas]);
    } catch (err) {
      if (!esColumnaFaltante(err)) throw err;
      await ejecutar(CONSULTAS.actualizarPerfilSinConfirmado, [cuentaId, marca, nombre, siglas]);
    }
  },
  maxIdColeccion: async (marca, coleccion) => Number((await ejecutar(CONSULTAS.maxIdColeccion, [marca, coleccion]))[0]?.n ?? 0),
  limpiarRegistrosCuenta: (marca, cuentaId) => ejecutar(CONSULTAS.limpiarRegistrosCuenta, [marca, cuentaId]),
  upsertRegistro: (marca, coleccion, clave, cuentaId, datos) =>
    ejecutar(CONSULTAS.upsertRegistro, [marca, coleccion, clave, cuentaId, JSON.stringify(datos)]),
  emitirConstanciaCurso: async (marca, cuentaId, tipo, ref, titulo, ahoraIso) =>
    (await ejecutar(CONSULTAS.emitirConstanciaCurso, [marca, cuentaId, tipo, ref, titulo, ahoraIso]))[0] ?? null,
  registrarWebinar: (webinarId, cuentaId, ahoraIso) => ejecutar(CONSULTAS.registrarWebinar, [webinarId, cuentaId, ahoraIso]),
  emitirConstanciasWebinar: (marca, cuentaId, ahoraIso) => ejecutar(CONSULTAS.emitirConstanciasWebinar, [marca, cuentaId, ahoraIso]),
  constanciasCuenta: (marca, cuentaId) => ejecutar(CONSULTAS.constanciasCuenta, [marca, cuentaId]),
});

const tipoConstancia = (tipo) => (String(tipo).toLowerCase() === "diplomado" ? "diplomado" : "curso");

const progresoConIndices = (indices, fecha) => {
  const visto = {};
  for (const i of indices) visto[i] = 100;
  return { done: indices, visto, ultimoAcceso: fecha };
};

const yaExisteEnAuth = (e) => e?.code === "email_exists" || e?.status === 422 || /already|registered|exists/i.test(e?.message ?? "");

async function buscarCuentaEnAuth(admin, correo) {
  if (!admin?.listUsers) return null;
  const objetivo = correo.trim().toLowerCase();
  for (let page = 1; page <= 20; page++) {
    const r = await admin.listUsers({ page, perPage: 1000 });
    const lista = r?.data?.users ?? [];
    const hit = lista.find((u) => String(u.email ?? "").trim().toLowerCase() === objetivo);
    if (hit?.id) return hit.id;
    if (lista.length < 1000) break;
  }
  return null;
}

/**
 * Crea/actualiza los 5 usuarios QA (A, B, C, D + Tutoriales) en la marca indicada.
 * db = repositorioQa(...); admin = { createUser, updateUserById, listUsers } de supabase.auth.admin (null con simular).
 */
export async function prepararEscenarios({
  db,
  admin,
  marca = "kiron",
  cursoSlug = null,
  password = null,
  simular = false,
  modo,
  ahora = new Date(),
  escenarios = ESCENARIOS_QA,
}) {
  if (!MARCAS.includes(marca)) throw new GuardaError(`Marca desconocida: ${marca}.`);
  if (!modo) throw new GuardaError("Falta el modo de la guarda (pruebas o produccion).");
  verificarCorreos(
    escenarios.map((e) => e.correo),
    modo,
    "escenarios QA",
  );
  if (!simular) {
    if (!admin) throw new GuardaError("Falta el cliente de Supabase Auth.");
    if (!password || password.length < 8) {
      throw new GuardaError("Define QA_PASSWORD o --password=... (mínimo 8 caracteres) para crear/actualizar los usuarios de prueba.");
    }
  }

  const cursos = await db.cursosPublicados(marca);
  if (!cursos.length) throw new Error(`No hay cursos publicados en public.academia_cursos para la marca "${marca}".`);

  const elegido = cursoSlug
    ? cursos.find((c) => c.slug === cursoSlug)
    : (cursos.find((c) => contarLecciones(c.modulos) >= 3) ?? cursos[0]);
  if (!elegido) throw new Error(`No se encontró el curso publicado "${cursoSlug}" en la marca "${marca}".`);

  const diplomadoExtra = cursos.find((c) => c.slug !== elegido.slug && tipoConstancia(c.tipo) === "diplomado") ?? null;
  const totalLecciones = Math.max(1, contarLecciones(elegido.modulos));
  const parcialCount = Math.max(1, Math.min(totalLecciones - 1, Math.ceil(totalLecciones * 0.3)));
  const todasLasLecciones = Array.from({ length: totalLecciones }, (_, i) => i);
  const leccionesParciales = totalLecciones > 1 ? todasLasLecciones.slice(0, parcialCount) : [];

  const ahoraIso = ahora.toISOString();
  const hoyMx = fechaMx(ahora);
  const hoyIso = fechaIsoMx(ahora);
  let webinar = await db.webinarConcluido(marca, ahoraIso);

  if (simular) {
    return {
      simular: true,
      marca,
      curso: elegido.slug,
      tituloCurso: elegido.titulo,
      totalLecciones,
      leccionesParciales: leccionesParciales.length,
      webinar: webinar?.slug ?? "webinar-qa-muestra",
      diplomado: diplomadoExtra?.slug ?? null,
      usuarios: escenarios.map((e) => ({ clave: e.clave, correo: e.correo, nombre: e.nombre, descripcion: e.descripcion })),
    };
  }

  let nextEnrId = (await db.maxIdColeccion(marca, "inscripciones")) + 100;
  let nextAttId = (await db.maxIdColeccion(marca, "intentos")) + 100;
  const resultados = [];

  for (const esc of escenarios) {
    let cuentaId = await db.cuentaPorCorreoMarca(marca, esc.correo);
    let cuentaEstado = "existente";

    if (!cuentaId) {
      const r = await admin.createUser({
        email: esc.correo,
        password,
        email_confirm: true,
        app_metadata: { origen: "qa", escenario: esc.clave },
      });
      if (!r.error && r.data?.user?.id) {
        cuentaId = r.data.user.id;
        cuentaEstado = "creada";
      } else if (yaExisteEnAuth(r.error)) {
        cuentaId = await buscarCuentaEnAuth(admin, esc.correo);
        cuentaEstado = "existente";
      } else {
        throw new Error(`No se pudo crear la cuenta para escenario ${esc.clave}: ${r.error?.message ?? r.error?.code ?? "error desconocido"}`);
      }
    }

    if (!cuentaId) throw new Error(`Cuenta no encontrada para escenario ${esc.clave}.`);

    if (cuentaEstado === "existente" && admin.updateUserById) {
      const r = await admin.updateUserById(cuentaId, { password, email_confirm: true });
      if (r.error) throw new Error(`No se pudo actualizar contraseña para escenario ${esc.clave}: ${r.error.message ?? r.error.code}`);
    }

    await db.asegurarPerfil(cuentaId, marca, esc.correo, esc.nombre, esc.siglas);
    await db.limpiarRegistrosCuenta(marca, cuentaId);

    /* Inscripción aprobada al curso principal */
    const enrId = nextEnrId++;
    await db.upsertRegistro(marca, "inscripciones", `${cuentaId}|${elegido.slug}`, cuentaId, {
      id: enrId,
      s: elegido.slug,
      st: "approved",
      f: hoyMx,
      por: "QA Escenarios",
      asignadoEn: hoyIso,
      activadoEn: hoyIso,
    });

    if (esc.clave === "A") {
      await db.upsertRegistro(marca, "avance", `${cuentaId}|${elegido.slug}`, cuentaId, {
        s: elegido.slug,
        ...progresoConIndices(leccionesParciales, hoyMx),
      });
    } else if (esc.clave === "B") {
      await db.upsertRegistro(marca, "avance", `${cuentaId}|${elegido.slug}`, cuentaId, {
        s: elegido.slug,
        ...progresoConIndices(todasLasLecciones, hoyMx),
      });
      const attId = nextAttId++;
      await db.upsertRegistro(marca, "intentos", String(attId), cuentaId, {
        id: attId,
        s: elegido.slug,
        n: 1,
        f: hoyMx,
        nota: 50,
        ok: false,
        t: 380,
        estado: "calificado",
        ans: null,
        preguntas: [],
        sesion: null,
        iniciadaEn: null,
        venceEn: null,
      });
    } else if (esc.clave === "C" || esc.clave === "D") {
      await db.upsertRegistro(marca, "avance", `${cuentaId}|${elegido.slug}`, cuentaId, {
        s: elegido.slug,
        ...progresoConIndices(todasLasLecciones, hoyMx),
      });
      const attId = nextAttId++;
      await db.upsertRegistro(marca, "intentos", String(attId), cuentaId, {
        id: attId,
        s: elegido.slug,
        n: 1,
        f: hoyMx,
        nota: 95,
        ok: true,
        t: 410,
        estado: "calificado",
        ans: null,
        preguntas: [],
        sesion: null,
        iniciadaEn: null,
        venceEn: null,
      });
      await db.emitirConstanciaCurso(marca, cuentaId, tipoConstancia(elegido.tipo), elegido.slug, elegido.titulo, ahoraIso);

      if (esc.clave === "D") {
        if (!webinar) webinar = await db.crearWebinarConcluidoRespaldo(marca, ahoraIso);
        if (webinar) {
          await db.registrarWebinar(webinar.id, cuentaId, ahoraIso);
          await db.emitirConstanciasWebinar(marca, cuentaId, ahoraIso);
        }
        if (diplomadoExtra) {
          const dipEnrId = nextEnrId++;
          await db.upsertRegistro(marca, "inscripciones", `${cuentaId}|${diplomadoExtra.slug}`, cuentaId, {
            id: dipEnrId,
            s: diplomadoExtra.slug,
            st: "approved",
            f: hoyMx,
            por: "QA Escenarios",
            asignadoEn: hoyIso,
            activadoEn: hoyIso,
          });
          const dipLecciones = Array.from({ length: Math.max(1, contarLecciones(diplomadoExtra.modulos)) }, (_, i) => i);
          await db.upsertRegistro(marca, "avance", `${cuentaId}|${diplomadoExtra.slug}`, cuentaId, {
            s: diplomadoExtra.slug,
            ...progresoConIndices(dipLecciones, hoyMx),
          });
          await db.emitirConstanciaCurso(marca, cuentaId, "diplomado", diplomadoExtra.slug, diplomadoExtra.titulo, ahoraIso);
        }
      }
    }
    /* Escenario TUTORIAL (K-28): solo inscripción aprobada con 0 % de avance (limpio para grabar). */

    const constancias = await db.constanciasCuenta(marca, cuentaId);
    resultados.push({
      clave: esc.clave,
      correo: esc.correo,
      nombre: esc.nombre,
      cuentaEstado,
      constancias: constancias.length,
    });
  }

  return {
    simular: false,
    marca,
    curso: elegido.slug,
    tituloCurso: elegido.titulo,
    totalLecciones,
    leccionesParciales: leccionesParciales.length,
    webinar: webinar?.slug ?? "webinar-qa-muestra",
    diplomado: diplomadoExtra?.slug ?? null,
    usuarios: resultados,
  };
}

async function main() {
  const args = process.argv.slice(2);
  const marca = args.find((a) => !a.startsWith("--")) ?? "kiron";
  const cursoSlug = opcion(args, "curso");
  const password = opcion(args, "password") ?? process.env.QA_PASSWORD ?? null;
  const produccion = opcion(args, "produccion");
  const simular = args.includes("--simular");

  let guarda;
  try {
    guarda = verificarProyecto({
      databaseUrl: process.env.DATABASE_URL,
      supabaseUrl: simular ? undefined : process.env.SUPABASE_URL,
      produccion,
    });
  } catch (e) {
    console.error(`[qa:escenarios] ${e.message}`);
    process.exit(2);
  }

  const { default: postgres } = await import("postgres");
  const sql = postgres(process.env.DATABASE_URL, { max: 1, prepare: false });
  let admin = null;
  if (!simular) {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
      await sql.end();
      console.error("[qa:escenarios] Falta SUPABASE_SERVICE_ROLE_KEY.");
      process.exit(2);
    }
    const { createClient } = await import("@supabase/supabase-js");
    admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    }).auth.admin;
  }

  try {
    const db = repositorioQa((texto, params = []) => sql.unsafe(texto, params));
    const res = await prepararEscenarios({ db, admin, marca, cursoSlug, password, simular, modo: guarda.modo });
    console.log(JSON.stringify(res, null, 2));
    if (!simular) {
      console.log("\nListo. Si la API ya estaba encendida, reiníciala para recargar academia_registros en memoria.");
    }
  } catch (e) {
    console.error(`[qa:escenarios] ${e instanceof Error ? e.message : String(e)}`);
    process.exit(2);
  } finally {
    await sql.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
