#!/usr/bin/env node
/**
 * Crea en Supabase Auth una cuenta por cada usuario de legado.usuarios que no la tiene y da de alta su perfil en
 * public.perfiles con legado.alta_perfil. Port de Kiron_Migracion_WordPress_v1_24-11-2026 con los ajustes del plan
 * (sección 2) y de la decisión del 07/12/2026:
 *   - El correo se compara con lower() en los dos lados (antes, un correo con mayúsculas quedaba como error).
 *   - El perfil va a public.perfiles (legado.alta_perfil), no a user_metadata (que el usuario puede editar).
 *   - Las cuentas se crean confirmadas y SIN contraseña: el médico la trae de WordPress en su primer inicio de sesión
 *     (apps/api/src/modules/migracion). En app_metadata solo va el origen, sin datos personales.
 *   - 100 % idempotente: toma usuarios sin cuenta_id o con cuenta pero sin perfil en la marca; si el correo ya tiene
 *     cuenta en Auth, la enlaza. Se puede cortar y volver a correr. Omite a las personas anonimizadas (H-024).
 *   - Guarda (guarda.mjs): solo el proyecto de pruebas y solo correos .test, salvo --produccion=<ref>.
 *   - Nunca imprime correos, hashes ni cadenas de conexión: solo conteos, wp_id y códigos de error.
 *   - Nivel académico: normalizarNivel de @kiron/shared sobre campos_registro[--clave-ocupacion]. Por omisión la clave
 *     de la exportación real, "Nivel Académico" (CLAVE_NIVEL_WP, confirmada el 10/12/2026).
 *   - Cédula profesional: campos_registro "Cédula Profesional" o "Cédula profesional" (CLAVES_CEDULA_WP). alta_perfil
 *     solo la guarda si son de 1 a 8 dígitos.
 *   - Registros de bots (decisión del 10/12/2026): no se crea cuenta a quien tiene nombre y apellido de cadenas al azar
 *     (pareceBot), sin inscripciones, registros a webinars ni constancias y sin correo .mx. En la exportación del
 *     24/11/2026 son 4,132, registrados en oleadas entre agosto y noviembre de 2023. Siguen en legado.usuarios.
 *     --incluir-bots desactiva el filtro.
 *
 * Uso (desde la raíz; DATABASE_URL = conexión directa 5432 con el usuario postgres):
 *   DATABASE_URL=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *     npm run migracion:cuentas -- [marca] [--limite=N] [--simular] [--clave-ocupacion=<clave>] [--incluir-bots] [--produccion=<ref>]
 * Sale con 0 si todo salió bien, 1 si hubo errores por usuario, 2 si la guarda o la configuración lo impiden.
 */
import { setTimeout as espera } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { CLAVE_NIVEL_WP, CLAVES_CEDULA_WP, normalizarNivel } from "@kiron/shared";

export const NIVEL_MIGRADO = "estudiante";
import { GuardaError, opcion, verificarCorreos, verificarProyecto } from "./guarda.mjs";

export const MARCAS = ["kiron", "petspharma", "vetspharma"];

/* Consultas con parámetros posicionales: las mismas para postgres.js (sql.unsafe) y PGlite (pruebas). */
export const CONSULTAS = {
  pendientes: `
    select u.wp_id, u.email, u.campos_registro, u.cuenta_id, u.nombre, u.apellidos,
           (exists (select 1 from legado.inscripciones i where i.marca = u.marca and i.usuario_wp_id = u.wp_id)
            or exists (select 1 from legado.registros_webinar w where w.marca = u.marca and w.usuario_wp_id = u.wp_id)
            or exists (select 1 from legado.constancias_cursos c where c.marca = u.marca and c.usuario_wp_id = u.wp_id)) as con_actividad
      from legado.usuarios u
     where u.marca = $1
       and not exists (select 1 from legado.anonimizaciones a where a.marca = u.marca and a.wp_id = u.wp_id)
       and (u.cuenta_id is null
            or not exists (select 1 from public.perfiles p where p.cuenta_id = u.cuenta_id and p.marca = u.marca))
     order by u.wp_id
     limit $2`,
  cuentaPorCorreo: `select id from auth.users where lower(email) = lower(btrim($1)) limit 1`,
  enlazar: `update legado.usuarios set cuenta_id = $3 where marca = $1 and wp_id = $2 and cuenta_id is null`,
  altaPerfil: `select legado.alta_perfil($1, $2, $3, $4, $5) as resultado`,
};

/* Acceso a la base a partir de una función (texto, parámetros) -> filas. */
export const repositorio = (ejecutar) => ({
  pendientes: (marca, limite) => ejecutar(CONSULTAS.pendientes, [marca, limite ?? null]),
  cuentaPorCorreo: async (email) => (await ejecutar(CONSULTAS.cuentaPorCorreo, [email]))[0]?.id ?? null,
  enlazar: (marca, wpId, cuentaId) => ejecutar(CONSULTAS.enlazar, [marca, wpId, cuentaId]),
  altaPerfil: async (marca, wpId, nivel, ocupacion, cedula = null) => (await ejecutar(CONSULTAS.altaPerfil, [marca, wpId, nivel, ocupacion, cedula]))[0].resultado,
});

/* Nombre de bot: cadena de 8 o más letras y números, sin espacios ni acentos, con al menos 2 mayúsculas después de la
   primera letra (p. ej. "ViD8sGeRFL"). Un nombre real largo ("Christopher", "McDonaldson") no cumple. */
const cadenaAlAzar = (v) => typeof v === "string" && /^[A-Za-z0-9]{8,}$/.test(v) && (v.slice(1).match(/[A-Z]/g) ?? []).length >= 2;
export const pareceBot = (nombre, apellidos) => cadenaAlAzar(nombre) && cadenaAlAzar(apellidos);
/* Se omite solo si además no tiene actividad ni correo .mx. */
export const esRegistroDeBot = (u) => pareceBot(u.nombre, u.apellidos) && !u.con_actividad && !String(u.email ?? "").trim().toLowerCase().endsWith(".mx");

/* Ocupación capturada en WordPress dentro de campos_registro (jsonb). Solo texto; cualquier otra cosa es null. */
export function ocupacionDe(camposRegistro, clave) {
  if (!clave || !camposRegistro || typeof camposRegistro !== "object" || Array.isArray(camposRegistro)) return null;
  const v = camposRegistro[clave];
  return typeof v === "string" && v.trim() ? v : null;
}

/* Cédula capturada en WordPress: la primera de las claves que traiga texto. La validación la hace alta_perfil. */
export function cedulaDe(camposRegistro, claves = CLAVES_CEDULA_WP) {
  for (const clave of claves) {
    const v = ocupacionDe(camposRegistro, clave);
    if (v) return v.trim();
  }
  return null;
}

const yaRegistrado = (e) => e?.code === "email_exists" || e?.status === 422 || /already|registered|exists/i.test(e?.message ?? "");

/**
 * Proceso completo. db = repositorio(...); admin = { createUser } de supabase.auth.admin (null con simular).
 * Devuelve los conteos. Lanza GuardaError (sin tocar nada) si algún correo pendiente no es .test en modo pruebas.
 */
export async function crearCuentas({ db, admin, marca = "kiron", limite = null, simular = false, modo, claveOcupacion = null, incluirBots = false, clavesCedula = CLAVES_CEDULA_WP, concurrencia = 4, log = console.log, logError = console.error, reintentos = 5, pausa = 1000 }) {
  if (!MARCAS.includes(marca)) throw new GuardaError(`Marca desconocida: ${marca}.`);
  if (!modo) throw new GuardaError("Falta el modo de la guarda (pruebas o produccion).");
  if (!simular && !admin) throw new GuardaError("Falta el cliente de Supabase Auth.");

  const todos = await db.pendientes(marca, limite);
  const pendientes = incluirBots ? todos : todos.filter((u) => !esRegistroDeBot(u));
  const bots = todos.length - pendientes.length;
  /* Antes de escribir nada: en pruebas, ni un solo correo real. */
  verificarCorreos(
    pendientes.map((u) => u.email),
    modo,
    "legado.usuarios",
  );
  log(`${pendientes.length} usuario(s) de ${marca} por procesar (${modo}).${bots ? ` Se omiten ${bots} registro(s) de bots.` : ""}${simular ? " Simulación: no se escribe nada." : ""}`);

  const r = { bots, creadas: 0, enlazadas: 0, perfiles: { creado: 0, actualizado: 0, sin_cambios: 0, sin_cuenta: 0, sin_usuario: 0, anonimizado: 0 }, errores: 0 };

  const cuentaPara = async (u) => {
    if (u.cuenta_id) return u.cuenta_id;
    const existente = await db.cuentaPorCorreo(u.email);
    if (existente) {
      if (!simular) await db.enlazar(marca, u.wp_id, existente);
      r.enlazadas++;
      return existente;
    }
    if (simular) {
      r.creadas++;
      return null;
    }
    for (let intento = 1; intento <= reintentos; intento++) {
      let res;
      try {
        res = await admin.createUser({ email: u.email.trim().toLowerCase(), email_confirm: true, app_metadata: { origen: "wordpress", marca_origen: marca } });
      } catch {
        res = { data: null, error: { status: 0, code: "sin_conexion" } };
      }
      const { data, error } = res;
      if (!error && data?.user?.id) {
        await db.enlazar(marca, u.wp_id, data.user.id);
        r.creadas++;
        return data.user.id;
      }
      if (error && (error.status === 0 || error.status === 429 || error.status >= 500)) {
        await espera(pausa * intento);
        continue;
      }
      if (yaRegistrado(error)) {
        const ya = await db.cuentaPorCorreo(u.email);
        if (ya) {
          await db.enlazar(marca, u.wp_id, ya);
          r.enlazadas++;
          return ya;
        }
      }
      throw new Error(`código ${error?.code ?? error?.status ?? "desconocido"}`);
    }
    throw new Error("Supabase Auth no respondió después de varios intentos");
  };

  const procesar = async (u) => {
    try {
      const cuentaId = await cuentaPara(u);
      if (simular) {
        r.perfiles.creado++;
        return;
      }
      if (!cuentaId) return;
      /* Todas las cuentas migradas entran con nivel estudiante, sin excepción (decisión del 10/12/2026). Lo capturado en
         WordPress se conserva en ocupacion_original. */
      const { ocupacionOriginal } = normalizarNivel(ocupacionDe(u.campos_registro, claveOcupacion));
      const res = await db.altaPerfil(marca, u.wp_id, NIVEL_MIGRADO, ocupacionOriginal, cedulaDe(u.campos_registro, clavesCedula));
      r.perfiles[res] = (r.perfiles[res] ?? 0) + 1;
    } catch (e) {
      r.errores++;
      /* Sin correo, nombre ni detalle de la base o de Supabase: solo el wp_id y un código. */
      logError(`wp_id ${u.wp_id}: ${e instanceof Error && e.message.startsWith("código") ? e.message : "error al crear la cuenta o el perfil"}`);
    }
  };

  let i = 0;
  const trabajador = async () => {
    while (i < pendientes.length) {
      const u = pendientes[i++];
      await procesar(u);
      const hechos = i;
      if (hechos % 500 === 0) log(`${hechos}/${pendientes.length}`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrencia) }, trabajador));

  const p = r.perfiles;
  log(
    simular
      ? `Simulación: se crearían ${r.creadas} cuenta(s), se enlazarían ${r.enlazadas} y se darían de alta hasta ${p.creado} perfil(es).`
      : `Cuentas creadas ${r.creadas}, enlazadas ${r.enlazadas}. Perfiles: creados ${p.creado}, actualizados ${p.actualizado}, sin cambios ${p.sin_cambios}. Errores ${r.errores}.`,
  );
  return r;
}

/* ---------- Línea de comandos ---------- */
async function main() {
  const args = process.argv.slice(2);
  const marca = args.find((a) => !a.startsWith("--")) ?? "kiron";
  const limite = Number(opcion(args, "limite")) || null;
  const simular = args.includes("--simular");
  const produccion = opcion(args, "produccion");
  const claveOcupacion = opcion(args, "clave-ocupacion") ?? CLAVE_NIVEL_WP;
  const incluirBots = args.includes("--incluir-bots");

  let guarda;
  try {
    guarda = verificarProyecto({ databaseUrl: process.env.DATABASE_URL, supabaseUrl: process.env.SUPABASE_URL ?? null, produccion });
    if (!simular && !process.env.SUPABASE_SERVICE_ROLE_KEY) throw new GuardaError("Falta SUPABASE_SERVICE_ROLE_KEY.");
  } catch (e) {
    console.error(e instanceof GuardaError ? e.message : "Configuración inválida.");
    process.exit(2);
  }

  const { default: postgres } = await import("postgres");
  const sql = postgres(process.env.DATABASE_URL, { max: 4, onnotice: () => {} });
  let admin = null;
  if (!simular) {
    const { createClient } = await import("@supabase/supabase-js");
    admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } }).auth.admin;
  }
  let codigo;
  try {
    const r = await crearCuentas({ db: repositorio((texto, params) => sql.unsafe(texto, params)), admin, marca, limite, simular, modo: guarda.modo, claveOcupacion, incluirBots });
    codigo = r.errores ? 1 : 0;
  } catch (e) {
    console.error(e instanceof GuardaError ? e.message : "Falló la conexión o una consulta (sin detalles para no exponer datos).");
    codigo = 2;
  } finally {
    await sql.end({ timeout: 5 });
  }
  process.exit(codigo);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
