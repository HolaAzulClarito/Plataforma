/* Sesión y cookies (Etapa 2, Bloque 6). Supabase Auth se sustituye por un proveedor ficticio; los perfiles se leen de las
   migraciones reales en PGlite como kiron_api. Solo datos y tokens ficticios. */
import { Hono } from "hono";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { AUTH_MENSAJES } from "@kiron/shared";
import { app as appDemo } from "../src/app";
import { setDbForTests } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import {
  COOKIE_RENOVACION,
  COOKIE_SESION,
  RENOVACION_MAX_AGE,
  TOKEN_MAX,
  crearProveedorSupabase,
  escribirCookiesSesion,
  limpiarCookiesSesion,
  readSession,
  requireSession,
  verificarOrigen,
  type OpcionesSesion,
  type ProveedorAuth,
  type SesionActual,
  type SesionVars,
  type Tokens,
} from "../src/lib/session";
import { originMatcher } from "../src/lib/origins";
import { createTestDb, fakeAccount, type TestDb } from "./db/pglite";

const SES = `__Host-${COOKIE_SESION}`;
const REN = `__Host-${COOKIE_RENOVACION}`;
const BASE = "https://kiron.ficticio.test";

let t: TestDb;
let mvz: string;
let admin: string;
let sinPerfil: string;
let otraMarca: string;

beforeAll(async () => {
  t = await createTestDb();
  mvz = await fakeAccount(t.pg, 1);
  admin = await fakeAccount(t.pg, 2);
  sinPerfil = await fakeAccount(t.pg, 3);
  otraMarca = await fakeAccount(t.pg, 4);
  await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre, perfil_completo) values ($1, 'kiron', 'Persona Ficticia', true)", [mvz]);
  await t.pg.query("insert into public.perfiles (cuenta_id, marca, rol) values ($1, 'kiron', 'admin')", [admin]);
  await t.pg.query("insert into public.perfiles (cuenta_id, marca) values ($1, 'petspharma')", [otraMarca]);
  await t.pg.exec("set role kiron_api"); // el rol de producción, con sus permisos y RLS
  setDbForTests(t.db);
}, 60_000);
afterAll(async () => {
  setDbForTests(undefined);
  await t.close();
});
afterEach(() => vi.restoreAllMocks());

/* Proveedor ficticio: access tokens válidos -> cuenta; refresh tokens válidos -> tokens nuevos. */
const proveedor = (validos: Record<string, string>, renovables: Record<string, Tokens> = {}) => ({
  usuario: vi.fn(async (at: string) => (validos[at] ? { id: validos[at] } : null)),
  renovar: vi.fn(async (rt: string) => renovables[rt] ?? null),
});

const appSesion = (opc: OpcionesSesion) =>
  new Hono<SesionVars>()
    .use("*", readSession({ seguro: true, marca: "kiron", ...opc }))
    .get("/api/yo", (c) => c.json({ sesion: c.get("sesion"), role: c.get("role") }))
    .get("/api/me/x", requireSession("mvz"), (c) => c.json({ ok: true }))
    .get("/api/admin/x", requireSession("admin"), (c) => c.json({ ok: true }))
    .onError((err, c) => (err instanceof HttpError ? c.json({ error: err.message }, err.status) : c.json({ error: "Error interno" }, 500)));

const cookies = (pares: Record<string, string>) => ({ Cookie: Object.entries(pares).map(([k, v]) => `${k}=${v}`).join("; ") });
const setCookies = (r: Response) => r.headers.getSetCookie();
const yo = async (r: Response) => (await r.json()) as { sesion: SesionActual | null; role: string | null };
const pedir = (a: { request: Hono["request"] }, path: string, headers: Record<string, string> = {}) => a.request(`${BASE}${path}`, { headers });

describe("Cookies: escritura, lectura y limpieza", () => {
  const appCookies = (seguro: boolean) =>
    new Hono()
      .post("/entrar", (c) => {
        escribirCookiesSesion(c, { accessToken: "at-ficticio", refreshToken: "rt-ficticio", expiraEn: 3600 }, { seguro });
        return c.body(null, 204);
      })
      .post("/salir", (c) => {
        limpiarCookiesSesion(c, { seguro });
        return c.body(null, 204);
      });

  it("fuera de desarrollo: HttpOnly, Secure, SameSite=Lax, Path=/, prefijo __Host- y sin Domain", async () => {
    const [ses, ren] = setCookies(await appCookies(true).request(`${BASE}/entrar`, { method: "POST" }));
    expect(ses).toMatch(new RegExp(`^${SES}=at-ficticio;`));
    expect(ren).toMatch(new RegExp(`^${REN}=rt-ficticio;`));
    for (const c of [ses!, ren!]) {
      expect(c).toContain("HttpOnly");
      expect(c).toContain("Secure");
      expect(c).toContain("SameSite=Lax");
      expect(c).toContain("Path=/");
      expect(c).not.toMatch(/Domain=/i);
    }
    expect(ses).toContain("Max-Age=3600");
    expect(ren).toContain(`Max-Age=${RENOVACION_MAX_AGE}`);
    expect(RENOVACION_MAX_AGE).toBe(604800);
  });

  it("en desarrollo (http://localhost): sin Secure ni prefijo, el resto igual", async () => {
    const [ses, ren] = setCookies(await appCookies(false).request("http://localhost/entrar", { method: "POST" }));
    expect(ses).toMatch(new RegExp(`^${COOKIE_SESION}=at-ficticio;`));
    expect(ren).toMatch(new RegExp(`^${COOKIE_RENOVACION}=rt-ficticio;`));
    for (const c of [ses!, ren!]) {
      expect(c).not.toContain("Secure");
      expect(c).toContain("HttpOnly");
      expect(c).toContain("SameSite=Lax");
    }
  });

  it("una vigencia inválida usa 1 hora", async () => {
    const a = new Hono().post("/", (c) => {
      escribirCookiesSesion(c, { accessToken: "a", refreshToken: "r", expiraEn: Number.NaN }, { seguro: true });
      return c.body(null, 204);
    });
    expect(setCookies(await a.request(`${BASE}/`, { method: "POST" }))[0]).toContain("Max-Age=3600");
  });

  it("limpiar borra ambas cookies con Max-Age=0 y los mismos atributos", async () => {
    const r = setCookies(await appCookies(true).request(`${BASE}/salir`, { method: "POST" }));
    expect(r).toHaveLength(2);
    expect(r[0]).toMatch(new RegExp(`^${SES}=;`));
    expect(r[1]).toMatch(new RegExp(`^${REN}=;`));
    for (const c of r) {
      expect(c).toContain("Max-Age=0");
      expect(c).toContain("Secure");
      expect(c).toContain("Path=/");
    }
  });
});

describe("readSession: validación de la sesión", () => {
  it("sin cookies: sin sesión y sin consultar a Supabase", async () => {
    const p = proveedor({});
    const r = await pedir(appSesion({ proveedor: p }), "/api/yo");
    expect(await r.json()).toEqual({ sesion: null, role: null });
    expect(p.usuario).not.toHaveBeenCalled();
    expect(setCookies(r)).toEqual([]);
  });

  it("access token válido: sesión con el rol y perfil de public.perfiles (leído como kiron_api)", async () => {
    const p = proveedor({ "at-mvz": mvz });
    const r = await pedir(appSesion({ proveedor: p }), "/api/yo", cookies({ [SES]: "at-mvz", [REN]: "rt-mvz" }));
    expect(await r.json()).toEqual({ sesion: { cuentaId: mvz, rol: "mvz", perfilCompleto: true, nombre: "Persona Ficticia", pendientes: ["telefono"] }, role: "mvz" });
    expect(p.renovar).not.toHaveBeenCalled();
    expect(setCookies(r)).toEqual([]);
  });

  it("el rol sale del perfil, no del token", async () => {
    const r = await pedir(appSesion({ proveedor: proveedor({ "at-admin": admin }) }), "/api/yo", cookies({ [SES]: "at-admin" }));
    expect((await yo(r)).role).toBe("admin");
  });

  it("access token vencido y refresh token válido: renueva y escribe cookies nuevas", async () => {
    const p = proveedor({ "at-nuevo": mvz }, { "rt-viejo": { accessToken: "at-nuevo", refreshToken: "rt-nuevo", expiraEn: 3600 } });
    const r = await pedir(appSesion({ proveedor: p }), "/api/yo", cookies({ [SES]: "at-vencido", [REN]: "rt-viejo" }));
    expect((await yo(r)).sesion?.cuentaId).toBe(mvz);
    expect(p.renovar).toHaveBeenCalledWith("rt-viejo");
    const sc = setCookies(r);
    expect(sc[0]).toMatch(new RegExp(`^${SES}=at-nuevo;`));
    expect(sc[1]).toMatch(new RegExp(`^${REN}=rt-nuevo;`));
  });

  it("solo con la cookie de renovación (la de sesión ya caducó en el navegador): renueva", async () => {
    const p = proveedor({ "at-nuevo": mvz }, { "rt-viejo": { accessToken: "at-nuevo", refreshToken: "rt-nuevo", expiraEn: 3600 } });
    const r = await pedir(appSesion({ proveedor: p }), "/api/yo", cookies({ [REN]: "rt-viejo" }));
    expect((await yo(r)).role).toBe("mvz");
    expect(p.usuario).toHaveBeenCalledTimes(1);
    expect(setCookies(r)).toHaveLength(2);
  });

  it("ambos tokens inválidos o vencidos: sin sesión y se borran las cookies", async () => {
    const r = await pedir(appSesion({ proveedor: proveedor({}) }), "/api/yo", cookies({ [SES]: "at-malo", [REN]: "rt-malo" }));
    expect(await r.json()).toEqual({ sesion: null, role: null });
    const sc = setCookies(r);
    expect(sc).toHaveLength(2);
    for (const c of sc) expect(c).toContain("Max-Age=0");
  });

  it("renovación que entrega un token que no valida: sin sesión, no escribe los tokens nuevos", async () => {
    const p = proveedor({}, { rt: { accessToken: "at-raro", refreshToken: "rt-raro", expiraEn: 3600 } });
    const r = await pedir(appSesion({ proveedor: p }), "/api/yo", cookies({ [REN]: "rt" }));
    expect((await yo(r)).sesion).toBeNull();
    expect(setCookies(r).join(" ")).not.toContain("rt-raro");
  });

  it("cuenta válida sin perfil en esta marca: sin sesión", async () => {
    for (const id of [sinPerfil, otraMarca]) {
      const r = await pedir(appSesion({ proveedor: proveedor({ at: id }) }), "/api/yo", cookies({ [SES]: "at" }));
      expect((await yo(r)).sesion).toBeNull();
    }
  });

  it("la misma cuenta en otra marca sí tiene sesión allí", async () => {
    const r = await pedir(appSesion({ proveedor: proveedor({ at: otraMarca }), marca: "petspharma" }), "/api/yo", cookies({ [SES]: "at" }));
    expect((await yo(r)).sesion).toMatchObject({ cuentaId: otraMarca, rol: "mvz", perfilCompleto: false, nombre: null });
  });

  it(`un token de más de ${TOKEN_MAX} caracteres se ignora sin consultar a Supabase`, async () => {
    const p = proveedor({});
    const r = await pedir(appSesion({ proveedor: p }), "/api/yo", cookies({ [SES]: "x".repeat(TOKEN_MAX + 1) }));
    expect((await yo(r)).sesion).toBeNull();
    expect(p.usuario).not.toHaveBeenCalled();
  });

  it("cookies sin prefijo __Host- se ignoran fuera de desarrollo (no las pudo fijar otro subdominio)", async () => {
    const p = proveedor({ at: mvz });
    const r = await pedir(appSesion({ proveedor: p }), "/api/yo", cookies({ [COOKIE_SESION]: "at" }));
    expect((await yo(r)).sesion).toBeNull();
    expect(p.usuario).not.toHaveBeenCalled();
  });

  it("en desarrollo se leen las cookies sin prefijo", async () => {
    const r = await appSesion({ proveedor: proveedor({ at: mvz }), seguro: false }).request("http://localhost/api/yo", { headers: cookies({ [COOKIE_SESION]: "at" }) });
    expect((await yo(r)).role).toBe("mvz");
  });

  it("Supabase caído: 503 genérico (falla cerrada), sin tokens en la respuesta ni en los registros", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const caido: ProveedorAuth = {
      usuario: async () => {
        throw new HttpError(503, "Servicio no disponible. Intenta de nuevo en unos minutos.");
      },
      renovar: async () => null,
    };
    const r = await pedir(appSesion({ proveedor: caido }), "/api/yo", cookies({ [SES]: "at-secreto-ficticio", [REN]: "rt-secreto-ficticio" }));
    expect(r.status).toBe(503);
    const cuerpo = await r.text();
    expect(cuerpo).not.toContain("secreto-ficticio");
    expect(log.mock.calls.flat().join(" ")).not.toContain("secreto-ficticio");
    expect(setCookies(r)).toEqual([]); // una falla del servicio no borra la sesión del usuario
  });

  it("sin Supabase configurado y con cookies: 503, no una sesión vacía", async () => {
    const r = await pedir(appSesion({ proveedor: null }), "/api/yo", cookies({ [SES]: "at" }));
    expect(r.status).toBe(503);
  });

  it("base de datos caída: 503 y solo se registra el código", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    setDbForTests({
      execute: async () => {
        throw Object.assign(new Error(`fallo al leer ${mvz}`), { code: "ECONNREFUSED" });
      },
    } as never);
    try {
      const r = await pedir(appSesion({ proveedor: proveedor({ "at-secreto-ficticio": mvz }) }), "/api/yo", cookies({ [SES]: "at-secreto-ficticio" }));
      expect(r.status).toBe(503);
      expect(log.mock.calls.flat().join(" ")).toBe("[db] consulta fallida (código ECONNREFUSED: conexión rechazada; revisa host y puerto de DATABASE_URL)");
    } finally {
      setDbForTests(t.db);
    }
  });
});

describe("requireSession", () => {
  it("sin sesión: 401 con el mensaje del contrato", async () => {
    const r = await pedir(appSesion({ proveedor: proveedor({}) }), "/api/me/x");
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: AUTH_MENSAJES.sinSesion });
  });

  it("con otro rol: 403 con el mensaje del contrato", async () => {
    const r = await pedir(appSesion({ proveedor: proveedor({ at: mvz }) }), "/api/admin/x", cookies({ [SES]: "at" }));
    expect(r.status).toBe(403);
    expect(await r.json()).toEqual({ error: AUTH_MENSAJES.sinPermiso });
  });

  it("el administrador también pasa en las rutas del médico (prueba la plataforma con su cuenta)", async () => {
    const r = await pedir(appSesion({ proveedor: proveedor({ at: admin }) }), "/api/me/x", cookies({ [SES]: "at" }));
    expect(r.status).toBe(200);
  });

  it("con el rol pedido: pasa", async () => {
    const r = await pedir(appSesion({ proveedor: proveedor({ at: mvz }) }), "/api/me/x", cookies({ [SES]: "at" }));
    expect(r.status).toBe(200);
  });
});

describe("verificarOrigen (CSRF)", () => {
  const permitidos = originMatcher(["https://permitido.ficticio.test"]);
  const appOrigen = new Hono()
    .use("*", verificarOrigen(permitidos, { seguro: true }))
    .all("*", (c) => c.json({ ok: true }));
  const enviar = (method: string, path: string, headers: Record<string, string> = {}) => appOrigen.request(`${BASE}${path}`, { method, headers });
  const conCookie = cookies({ [SES]: "at" });

  it("con cookie de sesión, un POST de otro origen: 403", async () => {
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) {
      const r = await enviar(m, "/api/me/perfil", { ...conCookie, Origin: "https://malicioso.ficticio.test" });
      expect(r.status, m).toBe(403);
      expect(await r.json()).toEqual({ error: AUTH_MENSAJES.sinPermiso });
    }
  });

  it("mismo origen o un origen de ALLOWED_ORIGINS: pasa", async () => {
    expect((await enviar("POST", "/api/me/perfil", { ...conCookie, Origin: BASE })).status).toBe(200);
    expect((await enviar("POST", "/api/me/perfil", { ...conCookie, Origin: "https://permitido.ficticio.test" })).status).toBe(200);
  });

  it("sin Origin: pasa solo con Sec-Fetch-Site: same-origin", async () => {
    expect((await enviar("POST", "/api/me/perfil", conCookie)).status).toBe(403);
    expect((await enviar("POST", "/api/me/perfil", { ...conCookie, "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
    expect((await enviar("POST", "/api/me/perfil", { ...conCookie, "Sec-Fetch-Site": "same-origin" })).status).toBe(200);
  });

  it("GET, HEAD y OPTIONS no se revisan", async () => {
    for (const m of ["GET", "HEAD", "OPTIONS"]) expect((await enviar(m, "/api/me/perfil", { ...conCookie, Origin: "https://malicioso.ficticio.test" })).status, m).toBe(200);
  });

  it("/api/auth/* se revisa aunque no haya cookie (login CSRF)", async () => {
    expect((await enviar("POST", "/api/auth/sesion", { Origin: "https://malicioso.ficticio.test" })).status).toBe(403);
    expect((await enviar("POST", "/api/auth/sesion", { Origin: BASE })).status).toBe(200);
  });

  it("sin cookie y fuera de /api/auth: no se revisa (no hay sesión que suplantar)", async () => {
    expect((await enviar("POST", "/api/contacto", { Origin: "https://malicioso.ficticio.test" })).status).toBe(200);
  });
});

describe("Adaptador de Supabase", () => {
  type Respuesta = { data: unknown; error: { status?: number; code?: string } | null };
  const cliente = (getUser: () => Promise<Respuesta>, refreshSession: () => Promise<Respuesta> = getUser) => () => ({ getUser, refreshSession }) as never;
  const ok = (data: unknown) => async () => ({ data, error: null });
  const err = (error: { status?: number; code?: string }) => async () => ({ data: { user: null, session: null }, error });

  it("usuario: token válido -> { id }; inválido o vencido -> null", async () => {
    expect(await crearProveedorSupabase(cliente(ok({ user: { id: "u1", email: "no-se-usa@ficticio.test" } })), cliente(ok({}))).usuario("at")).toEqual({ id: "u1" });
    for (const e of [{ code: "bad_jwt", status: 403 }, { code: "session_not_found" }, { code: "user_not_found" }, { status: 401 }]) {
      expect(await crearProveedorSupabase(cliente(err(e)), cliente(ok({}))).usuario("at")).toBeNull();
    }
  });

  it("usuario: falla de red o 5xx -> HttpError 503 sin detalles", async () => {
    const red = crearProveedorSupabase(
      cliente(async () => {
        throw new Error("fetch failed ficticio.supabase.co");
      }),
      cliente(ok({})),
    );
    const e1 = await red.usuario("at").catch((e: unknown) => e);
    expect(e1).toBeInstanceOf(HttpError);
    expect((e1 as HttpError).status).toBe(503);
    expect((e1 as HttpError).message).not.toContain("ficticio");
    const e2 = await crearProveedorSupabase(cliente(err({ status: 500, code: "unexpected_failure" })), cliente(ok({}))).usuario("at").catch((e: unknown) => e);
    expect((e2 as HttpError).status).toBe(503);
  });

  it("renovar: tokens nuevos; refresh token usado o inválido -> null; falla -> 503", async () => {
    const valido = crearProveedorSupabase(cliente(ok({})), cliente(ok({ session: { access_token: "a2", refresh_token: "r2", expires_in: 1800 } })));
    expect(await valido.renovar("r1")).toEqual({ accessToken: "a2", refreshToken: "r2", expiraEn: 1800 });
    const sinVigencia = crearProveedorSupabase(cliente(ok({})), cliente(ok({ session: { access_token: "a2", refresh_token: "r2" } })));
    expect((await sinVigencia.renovar("r1"))?.expiraEn).toBe(3600);
    for (const e of [{ code: "refresh_token_already_used" }, { code: "refresh_token_not_found" }, { code: "session_expired" }, { status: 400 }]) {
      expect(await crearProveedorSupabase(cliente(ok({})), cliente(err(e))).renovar("r1")).toBeNull();
    }
    const caido = await crearProveedorSupabase(cliente(ok({})), cliente(err({ status: 502 }))).renovar("r1").catch((e: unknown) => e);
    expect((caido as HttpError).status).toBe(503);
  });

  it("renovar usa un cliente nuevo por llamada (no deja la sesión del usuario en el cliente compartido)", async () => {
    const fabrica = vi.fn(cliente(ok({ session: { access_token: "a", refresh_token: "r", expires_in: 60 } })));
    const p = crearProveedorSupabase(cliente(ok({})), fabrica);
    await p.renovar("r1");
    await p.renovar("r2");
    expect(fabrica).toHaveBeenCalledTimes(2);
  });
});

describe("Compatibilidad con AUTH_MODE=demo", () => {
  it("la app actual ignora las cookies de sesión: sin X-Demo-Role, /api/me sigue en 401", async () => {
    const r = await appDemo.request(`${BASE}/api/me/cursos`, { headers: cookies({ [SES]: "at-ficticio", [REN]: "rt-ficticio" }) });
    expect(r.status).toBe(401);
    expect(setCookies(r)).toEqual([]);
  });

  it("X-Demo-Role sigue funcionando igual con o sin cookies", async () => {
    const r = await appDemo.request(`${BASE}/api/me/cursos`, { headers: { "X-Demo-Role": "mvz", ...cookies({ [SES]: "at-ficticio" }) } });
    expect(r.status).toBe(200);
    expect(setCookies(r)).toEqual([]);
  });

  it("GET /api/sesion de demo responde igual y no escribe ni borra cookies", async () => {
    const sin = await appDemo.request(`${BASE}/api/sesion`);
    const con = await appDemo.request(`${BASE}/api/sesion`, { headers: cookies({ [SES]: "at-ficticio" }) });
    expect(con.status).toBe(sin.status);
    expect(await con.json()).toEqual(await sin.json());
    expect(setCookies(con)).toEqual([]);
  });
});
