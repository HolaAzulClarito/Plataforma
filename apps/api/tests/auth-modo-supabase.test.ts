/* Conexión de AUTH_MODE=supabase (Etapa 2, Bloque 8): env.ts, app.ts y /api/me/* en los dos modos.
   Supabase Auth se sustituye por uno ficticio en memoria; perfiles e intentos van contra las migraciones reales en PGlite
   como kiron_api. Solo datos ficticios. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ASISTENCIA_NO_DISPONIBLE, AUTH_MENSAJES, DEMO_ROLE_HEADER } from "@kiron/shared";
import { ADMIN_REQUIERE_2FA, app as appDemo, crearApp, type ConfigApp } from "../src/app";
import { demoResetHabilitado, parseEnv } from "../src/env";
import { setDbForTests } from "../src/lib/db";
import type { ProveedorAuth, Tokens } from "../src/lib/session";
import type { AuthSupabase } from "../src/modules/auth/service";
import { NOMBRE_PENDIENTE } from "../src/modules/constancias/service";
import { clearDbCoursesCache } from "../src/modules/cursos/repository";
import { attendees, SIN_NOMBRE } from "../src/modules/webinars/service";
import { db as store } from "../src/store";
import { createTestDb, fakeAccount, type TestDb } from "./db/pglite";
import { useDemo } from "./helpers";

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- cuerpos JSON leídos de forma libre, como en helpers.ts. */
const json = async (r: Response | Promise<Response>): Promise<any> => (await r).json();

const BASE = "https://kiron.ficticio.test";
const SECRETO = "secreto-ficticio-de-pruebas-0123456789";
const CLAVE = "Clave-Ficticia-123";
const ANA = "persona1@ficticio.test"; // mvz con nombre
const BETO = "persona2@ficticio.test"; // mvz migrado, sin nombre
const ADMIN = "persona3@ficticio.test";

const SUPABASE_COMPLETO = {
  NODE_ENV: "test",
  AUTH_MODE: "supabase",
  DATABASE_URL: "postgresql://kiron_api.ficticio:no-es-real@aws-0-us-east-1.pooler.supabase.com:6543/postgres",
  SUPABASE_URL: "https://ficticio.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "llave-ficticia-de-prueba-no-es-real",
  LOGIN_HMAC_SECRET: SECRETO,
};
const fallaEnv = (source: Record<string, string | undefined>): string => {
  try {
    parseEnv(source);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("se esperaba que la configuración se rechazara");
};

describe("env.ts con AUTH_MODE=supabase", () => {
  it("arranca con Supabase, base, llave y secreto, en pruebas, desarrollo y producción", () => {
    for (const NODE_ENV of ["development", "test", "production"]) expect(parseEnv({ ...SUPABASE_COMPLETO, NODE_ENV }).AUTH_MODE).toBe("supabase");
  });

  it("cada variable del login real es obligatoria y el error la nombra", () => {
    for (const k of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "DATABASE_URL", "LOGIN_HMAC_SECRET"] as const) {
      expect(fallaEnv({ ...SUPABASE_COMPLETO, [k]: undefined }), k).toContain(`${k}: Obligatoria con AUTH_MODE=supabase`);
      expect(fallaEnv({ ...SUPABASE_COMPLETO, [k]: "" }), `${k} vacía`).toContain(k);
    }
  });

  it("LOGIN_HMAC_SECRET corto se rechaza sin mostrar el valor", () => {
    const m = fallaEnv({ ...SUPABASE_COMPLETO, LOGIN_HMAC_SECRET: "corto-ficticio" });
    expect(m).toContain("LOGIN_HMAC_SECRET");
    expect(m).not.toContain("corto-ficticio");
  });

  it("ningún error muestra valores de secretos", () => {
    const m = fallaEnv({ ...SUPABASE_COMPLETO, DATABASE_URL: undefined, SUPABASE_SERVICE_ROLE_KEY: "corta" });
    expect(m).not.toContain("corta,");
    expect(m).not.toContain(SECRETO);
    expect(m).not.toContain("no-es-real");
  });

  it("AUTH_MODE=demo no cambia: no pide nada de Supabase y sigue siendo el valor por defecto", () => {
    expect(parseEnv({ NODE_ENV: "test" }).AUTH_MODE).toBe("demo");
    expect(parseEnv({ NODE_ENV: "development", AUTH_MODE: "demo" }).LOGIN_HMAC_SECRET).toBeUndefined();
    expect(fallaEnv({ NODE_ENV: "production", AUTH_MODE: "demo" })).toMatch(/AUTH_MODE=demo no se permite con NODE_ENV=production/);
  });

  it("ADMIN_SIN_2FA: por defecto no; si en pruebas o desarrollo; nunca en producción", () => {
    expect(parseEnv(SUPABASE_COMPLETO).ADMIN_SIN_2FA).toBe("no");
    expect(parseEnv({ ...SUPABASE_COMPLETO, ADMIN_SIN_2FA: "" }).ADMIN_SIN_2FA).toBe("no");
    for (const NODE_ENV of ["development", "test"]) expect(parseEnv({ ...SUPABASE_COMPLETO, NODE_ENV, ADMIN_SIN_2FA: "si" }).ADMIN_SIN_2FA).toBe("si");
    expect(fallaEnv({ ...SUPABASE_COMPLETO, NODE_ENV: "production", ADMIN_SIN_2FA: "si" })).toMatch(/ADMIN_SIN_2FA=si no se permite con NODE_ENV=production/);
    expect(fallaEnv({ ...SUPABASE_COMPLETO, ADMIN_SIN_2FA: "true" })).toContain("ADMIN_SIN_2FA");
  });

  it("/api/demo/reset nunca se habilita con supabase", () => {
    for (const NODE_ENV of ["development", "test", "production"] as const) expect(demoResetHabilitado({ NODE_ENV, AUTH_MODE: "supabase" })).toBe(false);
  });
});

/* ---------- App en modo supabase ---------- */

let t: TestDb;
const ids: Record<string, string> = {};
const comoSuper = async <T>(fn: () => Promise<T>) => {
  await t.pg.exec("reset role");
  try {
    return await fn();
  } finally {
    await t.pg.exec("set role kiron_api");
  }
};

/* Con sesión real las constancias viven en public.constancias (20261211000000): se siembra una como migrada. */
let folioN = 0;
const constanciaEnBase = async (cuentaId: string) => {
  const folio = `KI-2026-${900000 + ++folioN}`;
  await comoSuper(() =>
    t.pg.query(
      `insert into public.plantillas_constancia (marca, clave, nombre, tipo, imagen_ruta, ancho, alto, nombre_x, nombre_y, nombre_ancho, nombre_tam, nombre_peso, nombre_color)
       values ('kiron', 'curso_ficticio', 'Diseño ficticio', 'curso', 'kiron/curso_ficticio.jpg', 1650, 1275, 50, 40, 60, 24, 700, '#1f3f8f') on conflict do nothing`,
    ),
  );
  /* Con diseño asignado: sin él la constancia queda como "aún no disponible" (409). */
  await comoSuper(() =>
    t.pg.query(
      "insert into public.constancias (folio, cuenta_id, marca, tipo, ref, titulo, fecha, origen, plantilla) values ($1, $2, 'kiron', 'curso', 'kiroftal-2', 'Curso ficticio', '2026-12-01', 'migrada', 'curso_ficticio')",
      [folio, cuentaId],
    ),
  );
  return { cert: { folio } };
};

beforeAll(async () => {
  t = await createTestDb();
  for (const [n, correo] of [[1, ANA], [2, BETO], [3, ADMIN]] as const) ids[correo] = await fakeAccount(t.pg, n);
  await t.pg.exec("set role kiron_api");
  setDbForTests(t.db);
}, 60_000);
afterAll(async () => {
  clearDbCoursesCache();
  setDbForTests(undefined);
  await t.close();
});

useDemo(); // store en memoria y reloj fijos en cada prueba

beforeEach(async () => {
  clearDbCoursesCache();
  await comoSuper(async () => {
    await t.pg.exec("delete from public.intentos_login; delete from public.webinar_registros; delete from public.webinars; delete from public.academia_cursos; delete from public.perfiles;");
    /* Webinar publicado el 15/12/2026 20:00 (centro de México): es el "proximo" con el reloj fijo de useDemo. */
    await t.pg.exec(`insert into public.webinars (marca, slug, titulo, titulo_en, grado, ponente, inicio, duracion, umbral, modo, youtube_id, publicado)
      values ('kiron', 'webinar-ficticio', 'Webinar ficticio', 'Sample webinar', 'MVZ', 'Ponente Ficticio', '2026-12-16T02:00:00Z', 90, 45, 'youtube', 'abcdefghijk', true)`);
    await t.pg.exec(`insert into public.academia_cursos (id, marca, slug, titulo, tipo, categoria, estado, fecha, modulos, examen) values
      ('c-oftalmo', 'kiron', 'oftalmologia', 'Oftalmología', 'Diplomado', 'Oftalmología', 'publicado', '01/04/2026', '[{"nombre":"Módulo 1","lecciones":[{"titulo":"Lección 1","video":{"lib":"1","vid":"0f8fad5b-d9cb-469f-a165-70867728950e"},"dur":"10:00","adjuntos":[],"desbloqueo":""}]}]'::jsonb, '{"titulo":"Examen final","preguntas":[]}'::jsonb),
      ('c-kiroftal', 'kiron', 'kiroftal-2', 'Kiroftal 2', 'Curso', 'Oftalmología', 'publicado', '01/04/2026', '[]'::jsonb, '{"titulo":"Examen final","preguntas":[]}'::jsonb)`);
    await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre) values ($1, 'kiron', 'Ana Ficticia López')", [ids[ANA]]);
    await t.pg.query("insert into public.perfiles (cuenta_id, marca) values ($1, 'kiron')", [ids[BETO]]);
    await t.pg.query("insert into public.perfiles (cuenta_id, marca, rol) values ($1, 'kiron', 'admin')", [ids[ADMIN]]);
  });
});
afterEach(() => vi.restoreAllMocks());

const supabaseFalso = () => {
  const vivos = new Map<string, string>();
  let n = 0;
  const supabase: AuthSupabase = {
    iniciar: vi.fn(async (email: string, password: string) => {
      if (!ids[email] || password !== CLAVE) return null;
      n++;
      const tokens: Tokens = { accessToken: `at-${n}`, refreshToken: `rt-${n}`, expiraEn: 3600 };
      vivos.set(tokens.accessToken, ids[email]!);
      return { cuentaId: ids[email]!, tokens };
    }),
    revocar: vi.fn(async (at: string) => {
      vivos.delete(at);
    }),
    recuperar: vi.fn(async () => {}),
    revocarTodas: vi.fn(async () => {}),
    verificarRecuperacion: vi.fn(async () => null),
    registrar: vi.fn(async () => ({ estado: "existente" }) as const),
    confirmar: vi.fn(async () => null),
    fijarPassword: vi.fn(async () => "ok" as const),
  };
  const proveedor: ProveedorAuth = { usuario: async (at) => (vivos.has(at) ? { id: vivos.get(at)! } : null), renovar: async () => null };
  return { supabase, proveedor };
};

const CONFIG: ConfigApp = { NODE_ENV: "test", AUTH_MODE: "supabase", ALLOWED_ORIGINS: ["https://permitido.ficticio.test"], MARCA: "kiron" };
let app: ReturnType<typeof crearApp>;
let sb: ReturnType<typeof supabaseFalso>;
beforeEach(() => {
  sb = supabaseFalso();
  app = crearApp(CONFIG, { auth: { supabase: sb.supabase, intentos: { secreto: SECRETO }, migrar: async () => ({ estado: "sin_legado" }) }, sesion: { proveedor: sb.proveedor, seguro: true }, constancias: { disenos: "https://almacen.ficticio.test/constancias" } });
});

const pedir = (a: { request: typeof app.request }, method: string, path: string, opts: { body?: unknown; headers?: Record<string, string> } = {}) =>
  a.request(`${BASE}${path}`, {
    method,
    headers: { ...(method === "GET" ? {} : { Origin: BASE }), ...(opts.body === undefined ? {} : { "Content-Type": "application/json" }), ...opts.headers },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
/* Inicia sesión y devuelve el encabezado Cookie para las siguientes peticiones. */
const entrar = async (email: string): Promise<Record<string, string>> => {
  const r = await pedir(app, "POST", "/api/auth/sesion", { body: { email, password: CLAVE } });
  expect(r.status, email).toBe(200);
  return { Cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
};

describe("app.ts con AUTH_MODE=supabase", () => {
  it("monta /api/auth/*: login, /yo y salir", async () => {
    const c = await entrar(ANA);
    const yo = await pedir(app, "GET", "/api/auth/yo", { headers: c });
    expect(await yo.json()).toEqual({ rol: "mvz", perfilCompleto: false, nombre: "Ana Ficticia López", pendientes: ["telefono"] });
    expect((await pedir(app, "POST", "/api/auth/salir", { headers: c })).status).toBe(204);
    expect((await pedir(app, "GET", "/api/auth/yo", { headers: c })).status).toBe(401);
  });

  it("no existen las rutas de demo: /api/sesion ni /api/demo/reset (ni en desarrollo)", async () => {
    expect((await pedir(app, "GET", "/api/sesion", { headers: { [DEMO_ROLE_HEADER]: "mvz" } })).status).toBe(404);
    const dev = crearApp({ ...CONFIG, NODE_ENV: "development" }, { sesion: { proveedor: sb.proveedor } });
    expect((await pedir(dev, "POST", "/api/demo/reset", { headers: { Origin: BASE } })).status).toBe(404);
  });

  it("X-Demo-Role se ignora: no da acceso a /api/me ni a /api/admin", async () => {
    expect((await pedir(app, "GET", "/api/me/cursos", { headers: { [DEMO_ROLE_HEADER]: "mvz" } })).status).toBe(401);
    expect((await pedir(app, "GET", "/api/admin/cursos", { headers: { [DEMO_ROLE_HEADER]: "admin" } })).status).toBe(401);
  });

  it("CORS ya no anuncia X-Demo-Role", async () => {
    const r = await app.request(`${BASE}/api/me/cursos`, {
      method: "OPTIONS",
      headers: { Origin: "https://permitido.ficticio.test", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "content-type" },
    });
    expect(r.headers.get("access-control-allow-headers")?.toLowerCase()).not.toContain("x-demo-role");
    expect(r.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("/api/admin/*: sin sesión 401; con sesión de médico 403", async () => {
    const r1 = await pedir(app, "GET", "/api/admin/cursos");
    expect(r1.status).toBe(401);
    expect(await r1.json()).toEqual({ error: AUTH_MENSAJES.sinSesion });
    const r2 = await pedir(app, "GET", "/api/admin/cursos", { headers: await entrar(ANA) });
    expect(r2.status).toBe(403);
    expect(await r2.json()).toEqual({ error: AUTH_MENSAJES.sinPermiso });
  });

  it("CSRF: con sesión, escribir desde otro origen o sin Origin da 403", async () => {
    const c = await entrar(ANA);
    expect((await pedir(app, "POST", "/api/me/inscripciones", { body: { curso: "kiroftal-2" }, headers: { ...c, Origin: "https://malicioso.ficticio.test" } })).status).toBe(403);
    const sinOrigin = await app.request(`${BASE}/api/me/inscripciones`, { method: "POST", headers: { ...c, "Content-Type": "application/json" }, body: JSON.stringify({ curso: "kiroftal-2" }) });
    expect(sinOrigin.status).toBe(403);
    expect((await pedir(app, "POST", "/api/me/inscripciones", { body: { curso: "kiroftal-2" }, headers: { ...c, Origin: "https://permitido.ficticio.test" } })).status).toBe(201);
  });

  it("el sitio público funciona sin sesión y sin consultar a Supabase", async () => {
    const usuario = vi.spyOn(sb.proveedor, "usuario");
    expect((await pedir(app, "GET", "/api/cursos")).status).toBe(200);
    expect((await pedir(app, "GET", "/api/health")).status).toBe(200);
    expect((await pedir(app, "GET", "/api/catalogo/productos", { headers: { Cookie: "__Host-kiron_sesion=at-x" } })).status).not.toBe(503);
    expect(usuario).not.toHaveBeenCalled();
  });

  it("el detalle público de un curso reconoce la sesión real (temario con ajuste de login)", async () => {
    store().ajustes.resumen = true;
    store().ajustes.login = true;
    expect((await json(pedir(app, "GET", "/api/cursos/oftalmologia"))).temario).toBeNull();
    const conSesion = await json(pedir(app, "GET", "/api/cursos/oftalmologia", { headers: await entrar(ANA) }));
    expect(conSesion.temario).not.toBeNull();
  });
});

describe("/api/me/* con sesión real", () => {
  it("sin sesión: 401 con el mensaje del contrato", async () => {
    const r = await pedir(app, "GET", "/api/me/inscripciones");
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: AUTH_MENSAJES.sinSesion });
  });

  it("cada médico ve solo lo suyo (clave = id de la cuenta, nunca el médico de demo)", async () => {
    const ana = await entrar(ANA);
    const beto = await entrar(BETO);
    expect(await (await pedir(app, "GET", "/api/me/inscripciones", { headers: ana })).json()).toEqual([]); // no hereda las del demo
    expect((await pedir(app, "POST", "/api/me/inscripciones", { body: { curso: "kiroftal-2" }, headers: ana })).status).toBe(201);
    expect(await (await pedir(app, "GET", "/api/me/inscripciones", { headers: ana })).json()).toHaveLength(1);
    expect(await (await pedir(app, "GET", "/api/me/inscripciones", { headers: beto })).json()).toEqual([]);
    expect(store().inscripciones.filter((e) => e.u === ids[ANA])).toHaveLength(1);
    expect((await pedir(app, "GET", "/api/me/puntos", { headers: beto })).status).toBe(200);
  });

  it("una sesión revocada deja de tener acceso", async () => {
    const c = await entrar(ANA);
    await pedir(app, "POST", "/api/auth/salir", { headers: c });
    expect((await pedir(app, "GET", "/api/me/cursos", { headers: c })).status).toBe(401);
  });

  it("constancia: sin nombre en el perfil, 409; la verificación pública no muestra el id", async () => {
    const beto = await entrar(BETO);
    const { cert } = await constanciaEnBase(ids[BETO]!);
    const doc = await pedir(app, "GET", `/api/me/constancias/${cert.folio}`, { headers: beto });
    expect(doc.status).toBe(409);
    expect(await doc.json()).toEqual({ error: NOMBRE_PENDIENTE });
    const pub = await pedir(app, "GET", `/api/constancias/${cert.folio}`);
    expect(pub.status).toBe(200);
    const texto = await pub.text();
    expect(JSON.parse(texto).titular).toBeNull();
    expect(texto).not.toContain(ids[BETO]!);
  });

  it("constancia: con nombre en el perfil se descarga con ese nombre y la verificación lo abrevia", async () => {
    const ana = await entrar(ANA);
    const { cert } = await constanciaEnBase(ids[ANA]!);
    const doc = await pedir(app, "GET", `/api/me/constancias/${cert.folio}`, { headers: ana });
    expect(doc.status).toBe(200);
    const cuerpo = await doc.text();
    expect(JSON.parse(cuerpo).datos.nombre).toBe("Ana Ficticia López");
    expect(cuerpo).not.toContain(ids[ANA]!);
    expect((await json(pedir(app, "GET", `/api/constancias/${cert.folio}`))).titular).toBe("A. López");
    expect((await pedir(app, "GET", `/api/me/constancias/${cert.folio}`, { headers: await entrar(BETO) })).status).toBe(404); // no es suya
  });
});

describe("modo de sesión, administrador y webinars con sesión real", () => {
  it("GET /api/health informa el modo de sesión (la web lo compara con VITE_AUTH_MODE)", async () => {
    expect(await json(pedir(app, "GET", "/api/health"))).toMatchObject({ ok: true, auth: "supabase" });
    expect(await json(appDemo.request(`${BASE}/api/health`))).toMatchObject({ ok: true, auth: "demo" });
  });

  it("el administrador no puede iniciar sesión hasta que exista el doble factor (401 genérico, sin cookies)", async () => {
    const r = await pedir(app, "POST", "/api/auth/sesion", { body: { email: ADMIN, password: CLAVE } });
    expect(r.status).toBe(401);
    expect(r.headers.getSetCookie()).toEqual([]);
    expect(await r.json()).toEqual({ error: AUTH_MENSAJES.credencialesInvalidas });
  });

  it("ADMIN_SIN_2FA=si (solo pruebas): el admin entra y usa /api/admin; sin el interruptor, su sesión ya no pasa", async () => {
    const pruebas = crearApp({ ...CONFIG, ADMIN_SIN_2FA: "si" }, { auth: { supabase: sb.supabase, intentos: { secreto: SECRETO }, migrar: async () => ({ estado: "sin_legado" }) }, sesion: { proveedor: sb.proveedor, seguro: true }, constancias: { disenos: "https://almacen.ficticio.test/constancias" } });
    const r = await pedir(pruebas, "POST", "/api/auth/sesion", { body: { email: ADMIN, password: CLAVE } });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ rol: "admin" });
    const c = { Cookie: r.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ") };
    expect((await pedir(pruebas, "GET", "/api/admin/cursos", { headers: c })).status).toBe(200);
    /* El médico sigue sin entrar al administrador. */
    expect((await pedir(pruebas, "GET", "/api/admin/cursos", { headers: await entrar(ANA) })).status).toBe(403);
    /* El admin también usa lo del médico con su propia cuenta ("Panel de usuario", 16/12/2026). */
    expect((await pedir(pruebas, "GET", "/api/me/inscripciones", { headers: c })).status).toBe(200);
    expect((await pedir(pruebas, "GET", "/api/me/constancias", { headers: c })).status).toBe(200);
    /* La misma sesión contra una API sin el interruptor: 403 con el aviso de doble factor. */
    const sin = await pedir(app, "GET", "/api/admin/cursos", { headers: c });
    expect(sin.status).toBe(403);
    expect(await sin.json()).toEqual({ error: ADMIN_REQUIERE_2FA });
  });

  it("webinar: el registro se guarda con la cuenta real e informa que no hay asistencia simulada", async () => {
    const ana = await entrar(ANA);
    const r = await pedir(app, "POST", "/api/me/webinars/proximo/registro", { headers: ana });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ registrado: true, asistio: false, asistenciaDisponible: false, constancia: null });
    /* En Supabase, con la cuenta real; el alias "proximo" apunta al siguiente webinar publicado. */
    const filas = await comoSuper(async () => (await t.pg.query<{ cuenta_id: string }>("select r.cuenta_id from public.webinar_registros r join public.webinars w on w.id = r.webinar_id where w.slug = 'webinar-ficticio'")).rows);
    expect(filas).toEqual([{ cuenta_id: ids[ANA] }]);
    expect(store().registros.some((x) => x.u === ids[ANA])).toBe(false);
  });

  it("webinar: POST /asistencia responde 409 y no emite constancia ni puntos", async () => {
    const ana = await entrar(ANA);
    const constancias = store().constancias.length;
    const r = await pedir(app, "POST", "/api/me/webinars/proximo/asistencia", { headers: ana });
    expect(r.status).toBe(409);
    expect(await r.json()).toEqual({ error: ASISTENCIA_NO_DISPONIBLE });
    expect(store().asistencias.some((x) => x.u === ids[ANA])).toBe(false);
    expect(store().constancias.length).toBe(constancias);
    expect((await json(pedir(app, "GET", "/api/me/puntos", { headers: ana }))).saldo).toBe(0);
    expect(await json(pedir(app, "GET", "/api/me/webinars/proximo", { headers: ana }))).toMatchObject({ asistio: false, constancia: null });
  });

  it("webinar: la lista de asistentes muestra el nombre del perfil, nunca el id de la cuenta", async () => {
    store().asistencias.push({ u: ids[ANA]!, slug: "proximo" }, { u: ids[BETO]!, slug: "proximo" });
    const lista = await attendees("proximo");
    expect(lista).toContain("Ana Ficticia López");
    expect(lista).toContain(SIN_NOMBRE);
    expect(lista.join(" ")).not.toContain(ids[ANA]!);
    expect(lista.join(" ")).not.toContain(ids[BETO]!);
  });

  it("demo sin cambios: la asistencia simulada sigue funcionando", async () => {
    const r = await appDemo.request(`${BASE}/api/me/webinars/proximo/asistencia`, { method: "POST", headers: { [DEMO_ROLE_HEADER]: "mvz" } });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ asistio: true, asistenciaDisponible: true });
  });
});

describe("PATCH /api/me/perfil", () => {
  const patch = (headers: Record<string, string>, body: unknown) => pedir(app, "PATCH", "/api/me/perfil", { body, headers });

  it("completa el perfil y responde SesionInfo; /yo y la constancia lo reflejan", async () => {
    const beto = await entrar(BETO);
    const { cert } = await constanciaEnBase(ids[BETO]!);
    const r = await patch(beto, { nombre: "  Beto Ficticio Ruiz ", cedula: "12-345-67", nivel: "medico_veterinario" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ rol: "mvz", perfilCompleto: true, nombre: "Beto Ficticio Ruiz", pendientes: ["telefono"] });
    const fila = await comoSuper(async () => (await t.pg.query("select cedula, nivel, perfil_completo, rol from public.perfiles where cuenta_id = $1", [ids[BETO]])).rows);
    expect(fila).toEqual([{ cedula: "1234567", nivel: "medico_veterinario", perfil_completo: true, rol: "mvz" }]);
    expect(await (await pedir(app, "GET", "/api/auth/yo", { headers: beto })).json()).toMatchObject({ perfilCompleto: true });
    expect((await pedir(app, "GET", `/api/me/constancias/${cert.folio}`, { headers: beto })).status).toBe(200);
  });

  it("el nombre puede omitirse si el perfil ya lo tiene; la cédula puede ir vacía", async () => {
    const r = await patch(await entrar(ANA), { cedula: null, nivel: "estudiante" });
    expect(await r.json()).toEqual({ rol: "mvz", perfilCompleto: true, nombre: "Ana Ficticia López", pendientes: ["telefono"] });
  });

  it("con nombre en el perfil, el que viene en el cuerpo se ignora: el médico no puede cambiarlo (K-33)", async () => {
    const r = await patch(await entrar(ANA), { nombre: "Otro Nombre", cedula: null, nivel: "estudiante" });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ nombre: "Ana Ficticia López" });
  });

  it("sin nombre en el perfil ni en el cuerpo: 400 en el campo nombre y no marca completo", async () => {
    const r = await patch(await entrar(BETO), { cedula: null, nivel: "otro" });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: "Datos inválidos", campos: ["nombre"] });
    const fila = await comoSuper(async () => (await t.pg.query("select perfil_completo from public.perfiles where cuenta_id = $1", [ids[BETO]])).rows);
    expect(fila).toEqual([{ perfil_completo: false }]);
  });

  it("cédula o nivel inválidos: 400 sin reflejar el valor", async () => {
    const c = await entrar(ANA);
    const r1 = await patch(c, { cedula: "ABC-ficticia", nivel: "estudiante" });
    expect(r1.status).toBe(400);
    expect(await r1.text()).not.toContain("ABC-ficticia");
    expect((await patch(c, { cedula: null, nivel: "sin_dato" })).status).toBe(400);
  });

  it("no permite cambiar el rol aunque venga en el cuerpo", async () => {
    await patch(await entrar(ANA), { cedula: null, nivel: "otro", rol: "admin" });
    const fila = await comoSuper(async () => (await t.pg.query("select rol from public.perfiles where cuenta_id = $1", [ids[ANA]])).rows);
    expect(fila).toEqual([{ rol: "mvz" }]);
  });

  it("registro completo (K-38): con nombre y teléfono suma los puntos de la regla una sola vez", async () => {
    const c = await entrar(ANA);
    const saldo = async () => ((await json(pedir(app, "GET", "/api/me/puntos", { headers: c }))) as { saldo: number }).saldo;
    const antes = await saldo();
    const r1 = await json(patch(c, { cedula: null, nivel: "estudiante", telefono: "5500000031" }));
    expect(r1).toMatchObject({ perfilCompleto: true, puntosRegistro: 100 });
    expect(r1).not.toHaveProperty("pendientes");
    expect(await saldo()).toBe(antes + 100);
    const r2 = await json(patch(c, { cedula: null, nivel: "estudiante", telefono: "5500000032" }));
    expect(r2).not.toHaveProperty("puntosRegistro");
    expect(await saldo()).toBe(antes + 100);
  });

  it("sin sesión: 401; desde otro origen: 403", async () => {
    expect((await pedir(app, "PATCH", "/api/me/perfil", { body: { cedula: null, nivel: "otro" } })).status).toBe(401);
    expect((await patch({ ...(await entrar(ANA)), Origin: "https://malicioso.ficticio.test" }, { cedula: null, nivel: "otro" })).status).toBe(403);
  });

  it("POST /api/me/perfil/confirmar-nombre (K-11): confirma el nombre una sola vez y luego devuelve 409", async () => {
    await comoSuper(() => t.pg.query("update public.perfiles set nombre_confirmado = false where cuenta_id = $1", [ids[ANA]]));
    const c = await entrar(ANA);
    const yoAntes = await json(pedir(app, "GET", "/api/auth/yo", { headers: c }));
    expect(yoAntes).toMatchObject({ nombre: "Ana Ficticia López", confirmarNombre: true });

    const r1 = await pedir(app, "POST", "/api/me/perfil/confirmar-nombre", { body: { nombre: "  Ana   López García " }, headers: c });
    expect(r1.status).toBe(200);
    const body1 = await r1.json();
    expect(body1).toMatchObject({ rol: "mvz", perfilCompleto: true, nombre: "Ana López García" });
    expect(body1).not.toHaveProperty("confirmarNombre");

    const yoDespues = await json(pedir(app, "GET", "/api/auth/yo", { headers: c }));
    expect(yoDespues).toMatchObject({ nombre: "Ana López García" });
    expect(yoDespues).not.toHaveProperty("confirmarNombre");

    const r2 = await pedir(app, "POST", "/api/me/perfil/confirmar-nombre", { body: { nombre: "Otro Nombre" }, headers: c });
    expect(r2.status).toBe(409);
    expect(await r2.json()).toEqual({ error: AUTH_MENSAJES.nombreYaConfirmado });
  });
});

describe("AUTH_MODE=demo sin cambios", () => {
  it("las rutas de Etapa 2 no existen en demo", async () => {
    expect((await appDemo.request(`${BASE}/api/auth/sesion`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status).toBe(404);
    expect((await appDemo.request(`${BASE}/api/auth/yo`)).status).toBe(404);
    expect((await appDemo.request(`${BASE}/api/me/perfil`, { method: "PATCH", headers: { [DEMO_ROLE_HEADER]: "mvz", "Content-Type": "application/json" }, body: "{}" })).status).toBe(404);
  });

  it("/api/me sigue siendo el médico de demo con X-Demo-Role, y sin él 401", async () => {
    expect((await appDemo.request(`${BASE}/api/me/inscripciones`)).status).toBe(401);
    const r = await appDemo.request(`${BASE}/api/me/inscripciones`, { headers: { [DEMO_ROLE_HEADER]: "mvz" } });
    expect(r.status).toBe(200);
    expect((await json(r)).length).toBeGreaterThan(0); // las del médico de demo
  });

  it("escribir sin Origin sigue funcionando en demo (sin verificación de origen)", async () => {
    const r = await appDemo.request(`${BASE}/api/me/inscripciones`, { method: "POST", headers: { [DEMO_ROLE_HEADER]: "mvz", "Content-Type": "application/json" }, body: JSON.stringify({ curso: "kiroftal-2" }) });
    expect(r.status).toBe(201);
  });

  it("CORS de demo sigue anunciando X-Demo-Role y /api/sesion responde", async () => {
    const r = await appDemo.request(`${BASE}/api/me/cursos`, {
      method: "OPTIONS",
      headers: { Origin: "http://localhost:5173", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "x-demo-role" },
    });
    expect(r.headers.get("access-control-allow-headers")?.toLowerCase()).toContain("x-demo-role");
    expect((await appDemo.request(`${BASE}/api/sesion`, { headers: { [DEMO_ROLE_HEADER]: "mvz" } })).status).toBe(200);
  });

  it("la constancia del médico de demo conserva su nombre", async () => {
    const lista = await json(appDemo.request(`${BASE}/api/me/constancias`, { headers: { [DEMO_ROLE_HEADER]: "mvz" } }));
    expect(lista.length).toBeGreaterThan(0);
    const doc = await json(appDemo.request(`${BASE}/api/me/constancias/${lista[0].folio}`, { headers: { [DEMO_ROLE_HEADER]: "mvz" } }));
    expect(doc.datos.nombre).toBeTruthy();
    expect(doc.datos.nombre).not.toMatch(/^[0-9a-f]{8}-/);
  });
});
