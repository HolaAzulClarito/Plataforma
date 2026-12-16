/* Rutas /api/auth/* (Etapa 2, Bloque 7). Supabase Auth se sustituye por uno ficticio en memoria; perfiles, intentos y
   contraseñas de WordPress van contra las migraciones reales en PGlite como kiron_api. Solo datos ficticios. */
import { Hono } from "hono";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_MENSAJES } from "@kiron/shared";
import { setDbForTests } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import { COOKIE_RENOVACION, COOKIE_SESION, type ProveedorAuth, type Tokens } from "../src/lib/session";
import { INTENTOS_MAX } from "../src/modules/auth/intentos";
import { authRoutes } from "../src/modules/auth/routes";
import { BloqueoError, crearAuthSupabase, ESPERA_LIMITE_SUPABASE, type AuthSupabase } from "../src/modules/auth/service";
import { migrarPasswordLegado, type AdminAuth } from "../src/modules/migracion/service";
import { createTestDb, fakeAccount, type TestDb } from "./db/pglite";

const BASE = "https://kiron.ficticio.test";
const SES = `__Host-${COOKIE_SESION}`;
const REN = `__Host-${COOKIE_RENOVACION}`;
const SECRETO = "secreto-ficticio-de-pruebas-0123456789";

/* Contraseña de WordPress (vector phpass inventado, ver password-wordpress.test.ts). */
const CLAVE_WP = "Prueba-Kiron-2026!";
const PHPASS = "$P$BEuioMpZJyGcXiZYAroS1tJo3.oiXx0";

const MVZ = "persona1@ficticio.test";
const ADMIN = "persona2@ficticio.test";
const SIN_PERFIL = "persona3@ficticio.test";
const MIGRADO = "persona4@ficticio.test";
const CLAVE = "Clave-Ficticia-123";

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

beforeAll(async () => {
  t = await createTestDb();
  for (const [n, correo] of [[1, MVZ], [2, ADMIN], [3, SIN_PERFIL], [4, MIGRADO]] as const) ids[correo] = await fakeAccount(t.pg, n);
  await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre, perfil_completo) values ($1, 'kiron', 'Persona Ficticia', true)", [ids[MVZ]]);
  await t.pg.query("insert into public.perfiles (cuenta_id, marca, rol) values ($1, 'kiron', 'admin')", [ids[ADMIN]]);
  await t.pg.query("insert into public.perfiles (cuenta_id, marca) values ($1, 'kiron')", [ids[MIGRADO]]);
  await t.pg.exec("set role kiron_api");
  setDbForTests(t.db);
}, 60_000);
afterAll(async () => {
  setDbForTests(undefined);
  await t.close();
});
/* Cada prueba empieza sin intentos registrados y con la contraseña de WordPress pendiente. */
beforeEach(async () => {
  await comoSuper(async () => {
    await t.pg.exec("delete from public.intentos_login; delete from legado.password_legado; delete from legado.usuarios;");
    await t.pg.query("insert into legado.usuarios (marca, wp_id, email, cuenta_id) values ('kiron', 1, $1, $2)", [MIGRADO, ids[MIGRADO]]);
    await t.pg.query("insert into legado.password_legado (marca, wp_id, email, formato, hash) values ('kiron', 1, $1, 'phpass', $2)", [MIGRADO, PHPASS]);
  });
});
afterEach(() => vi.restoreAllMocks());

/* Supabase Auth ficticio: cuentas en memoria (el migrado aún sin contraseña), tokens emitidos y revocados. */
const supabaseFalso = () => {
  const claves = new Map<string, string>([
    [MVZ, CLAVE],
    [ADMIN, CLAVE],
    [SIN_PERFIL, CLAVE],
  ]);
  const vivos = new Map<string, string>(); // access token -> cuenta
  const renovables = new Map<string, string>(); // refresh token -> cuenta
  let n = 0;
  const emitir = (correo: string): Tokens => {
    n++;
    const tk = { accessToken: `at-${n}`, refreshToken: `rt-${n}`, expiraEn: 3600 };
    vivos.set(tk.accessToken, ids[correo]!);
    renovables.set(tk.refreshToken, ids[correo]!);
    return tk;
  };
  const supabase: AuthSupabase = {
    iniciar: vi.fn(async (email: string, password: string) => (claves.get(email) === password ? { cuentaId: ids[email]!, tokens: emitir(email) } : null)),
    revocar: vi.fn(async (at: string) => {
      vivos.delete(at);
    }),
    recuperar: vi.fn(async () => {}),
    revocarTodas: vi.fn(async (at: string) => {
      const cuenta = vivos.get(at);
      for (const [k, v] of vivos) if (v === cuenta) vivos.delete(k);
    }),
    verificarRecuperacion: vi.fn(async (token: string) => {
      const correo = enlaces.get(token);
      if (!correo) return null;
      enlaces.delete(token); // un solo uso
      return { cuentaId: ids[correo]!, email: correo, accessToken: emitir(correo).accessToken };
    }),
    fijarPassword: vi.fn(async (id: string, password: string) => {
      if (password.length < 6) return "fuera_de_politica" as const;
      claves.set(Object.keys(ids).find((k) => ids[k] === id)!, password);
      return "ok" as const;
    }),
    /* Alta: la cuenta existe en auth.users desde el registro, pero no entra hasta confirmar el correo. */
    registrar: vi.fn(async (email: string, password: string) => {
      if (ids[email]) return { estado: "existente" as const };
      const r = await comoSuper(() => t.pg.query<{ id: string }>("insert into auth.users (email) values ($1) returning id", [email]));
      ids[email] = r.rows[0]!.id;
      porConfirmar.set(email, password);
      altas.set(`al${String(altas.size + 1).padStart(30, "0")}`, email);
      return { estado: "nueva" as const, cuentaId: ids[email]! };
    }),
    confirmar: vi.fn(async (token: string) => {
      const correo = altas.get(token);
      if (!correo) return null;
      altas.delete(token); // un solo uso
      claves.set(correo, porConfirmar.get(correo)!);
      return { cuentaId: ids[correo]!, email: correo, tokens: emitir(correo) };
    }),
  };
  /* Altas pendientes de confirmar: correo -> contraseña, y token del correo de alta -> correo. */
  const porConfirmar = new Map<string, string>();
  const altas = new Map<string, string>();
  const enlaceAlta = (correo: string) => [...altas].find(([, c]) => c === correo)?.[0] ?? null;
  /* Enlaces de recuperación emitidos (token -> correo), como los que manda Supabase. */
  const enlaces = new Map<string, string>();
  const enlace = (correo: string) => {
    const token = `tk${String(enlaces.size + 1).padStart(30, "0")}`;
    enlaces.set(token, correo);
    return token;
  };
  const proveedor: ProveedorAuth = {
    usuario: async (at) => (vivos.has(at) ? { id: vivos.get(at)! } : null),
    renovar: async () => null,
  };
  /* Cliente admin para migrarPasswordLegado: fija la contraseña en el Supabase ficticio. */
  const admin: AdminAuth = {
    updateUserById: async (id, { password }) => {
      const correo = Object.keys(ids).find((k) => ids[k] === id)!;
      claves.set(correo, password);
      return { error: null };
    },
  };
  return { supabase, proveedor, admin, vivos, enlace, enlaceAlta };
};

let sb: ReturnType<typeof supabaseFalso>;
let app: Hono;
beforeEach(() => {
  sb = supabaseFalso();
  app = new Hono()
    .route(
      "/api",
      authRoutes({
        auth: { supabase: sb.supabase, marca: "kiron", intentos: { secreto: SECRETO }, migrar: (e, p) => migrarPasswordLegado(e, p, "kiron", sb.admin) },
        sesion: { proveedor: sb.proveedor, seguro: true },
        origenes: [],
      }),
    )
    .onError((err, c) => (err instanceof HttpError ? c.json({ error: err.message }, err.status) : c.json({ error: "Error interno" }, 500)));
});

const post = (path: string, body?: unknown, headers: Record<string, string> = {}) =>
  app.request(`${BASE}${path}`, {
    method: "POST",
    headers: { Origin: BASE, ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const entrar = (email: string, password: string, headers: Record<string, string> = {}) => post("/api/auth/sesion", { email, password }, headers);
const cookiesDe = (r: Response) => Object.fromEntries(r.headers.getSetCookie().map((c) => c.split(";")[0]!.split("=") as [string, string]));
const conCookies = (c: Record<string, string>) => ({ Cookie: Object.entries(c).map(([k, v]) => `${k}=${v}`).join("; ") });
const intentos = () => comoSuper(async () => (await t.pg.query<{ exitoso: boolean }>("select exitoso from public.intentos_login order by id")).rows.map((r) => r.exitoso));

describe("POST /api/auth/sesion: inicio de sesión válido", () => {
  it("200 con SesionInfo, cookies de sesión y registra el intento exitoso", async () => {
    const r = await entrar(MVZ, CLAVE);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ rol: "mvz", perfilCompleto: true, nombre: "Persona Ficticia", pendientes: ["telefono"] });
    const sc = r.headers.getSetCookie();
    expect(sc[0]).toMatch(new RegExp(`^${SES}=at-1;.*HttpOnly`));
    expect(sc[1]).toMatch(new RegExp(`^${REN}=rt-1;`));
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await intentos()).toEqual([true]);
  });

  it("acepta el correo con mayúsculas y espacios (se normaliza antes de Supabase)", async () => {
    expect((await entrar("  PERSONA1@Ficticio.TEST ", CLAVE)).status).toBe(200);
    expect(sb.supabase.iniciar).toHaveBeenCalledWith(MVZ, CLAVE);
  });

  it("la respuesta no incluye el id de la cuenta, tokens ni el correo", async () => {
    const texto = await (await entrar(MVZ, CLAVE)).text();
    for (const s of [ids[MVZ]!, "at-1", "rt-1", MVZ]) expect(texto).not.toContain(s);
  });
});

describe("POST /api/auth/sesion: migración sobre la marcha", () => {
  it("contraseña de WordPress: migra, entra con el segundo intento y vacía el hash", async () => {
    const r = await entrar(MIGRADO, CLAVE_WP);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ rol: "mvz", perfilCompleto: false, nombre: null, pendientes: ["nombre", "telefono"] });
    expect(sb.supabase.iniciar).toHaveBeenCalledTimes(2);
    const hash = await comoSuper(async () => (await t.pg.query<{ hash: string | null; migrado: boolean }>("select hash, migrado_en is not null as migrado from legado.password_legado")).rows);
    expect(hash).toEqual([{ hash: null, migrado: true }]);
    expect(await intentos()).toEqual([true]);
  });

  it("después de migrar, entra directo con Supabase (sin volver a WordPress)", async () => {
    await entrar(MIGRADO, CLAVE_WP);
    const iniciar = vi.mocked(sb.supabase.iniciar);
    iniciar.mockClear();
    expect((await entrar(MIGRADO, CLAVE_WP)).status).toBe(200);
    expect(iniciar).toHaveBeenCalledTimes(1);
  });

  it("contraseña de WordPress incorrecta: 401 genérico, no migra y cuenta el fallo", async () => {
    const r = await entrar(MIGRADO, "Otra-Clave-Ficticia");
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: AUTH_MENSAJES.credencialesInvalidas });
    expect(sb.supabase.iniciar).toHaveBeenCalledTimes(1);
    expect(await intentos()).toEqual([false]);
  });
});

describe("POST /api/auth/sesion: contraseña incorrecta y bloqueo", () => {
  it("contraseña incorrecta y correo inexistente: mismo 401, sin cookies", async () => {
    const a = await entrar(MVZ, "incorrecta");
    const b = await entrar("nadie@ficticio.test", "incorrecta");
    expect([a.status, b.status]).toEqual([401, 401]);
    expect(await a.json()).toEqual(await b.json());
    expect(a.headers.getSetCookie()).toEqual([]);
  });

  it(`${INTENTOS_MAX} fallidos bloquean: 429 con Retry-After, sin intentar el login ni registrar más`, async () => {
    for (let i = 0; i < INTENTOS_MAX; i++) expect((await entrar(MVZ, "incorrecta")).status).toBe(401);
    vi.mocked(sb.supabase.iniciar).mockClear();
    const r = await entrar(MVZ, CLAVE); // ni con la contraseña correcta
    expect(r.status).toBe(429);
    expect(await r.json()).toEqual({ error: AUTH_MENSAJES.demasiadosIntentos });
    expect(Number(r.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(sb.supabase.iniciar).not.toHaveBeenCalled();
    expect(await intentos()).toHaveLength(INTENTOS_MAX);
  });

  it("un éxito reinicia el conteo", async () => {
    for (let i = 0; i < INTENTOS_MAX - 1; i++) await entrar(MVZ, "incorrecta");
    expect((await entrar(MVZ, CLAVE)).status).toBe(200);
    for (let i = 0; i < INTENTOS_MAX - 1; i++) expect((await entrar(MVZ, "incorrecta")).status).toBe(401);
  });

  it("el bloqueo es por correo: otro correo entra", async () => {
    for (let i = 0; i < INTENTOS_MAX; i++) await entrar(SIN_PERFIL, "incorrecta");
    expect((await entrar(MVZ, CLAVE)).status).toBe(200);
  });

  it("credenciales válidas sin perfil en la marca: 401 genérico, cuenta el fallo y revoca la sesión emitida", async () => {
    const r = await entrar(SIN_PERFIL, CLAVE);
    expect(r.status).toBe(401);
    expect(await r.json()).toEqual({ error: AUTH_MENSAJES.credencialesInvalidas });
    expect(sb.supabase.revocar).toHaveBeenCalledWith("at-1");
    expect(sb.vivos.size).toBe(0);
    expect(await intentos()).toEqual([false]);
  });

  it("rol admin: 401 genérico hasta tener doble factor, y revoca la sesión emitida", async () => {
    const r = await entrar(ADMIN, CLAVE);
    expect(r.status).toBe(401);
    expect(r.headers.getSetCookie()).toEqual([]);
    expect(sb.vivos.size).toBe(0);
  });

  it("cuerpo inválido: 400 sin reflejar valores ni contar intentos", async () => {
    const r = await post("/api/auth/sesion", { email: "no-es-correo", password: "secreto-ficticio" });
    expect(r.status).toBe(400);
    expect(await r.text()).not.toContain("secreto-ficticio");
    expect(await intentos()).toEqual([]);
  });

  it("Supabase caído: 503 genérico, sin contar intento y sin datos sensibles en registros", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(sb.supabase.iniciar).mockRejectedValueOnce(new HttpError(503, "Servicio no disponible. Intenta de nuevo en unos minutos."));
    const r = await entrar(MVZ, CLAVE);
    expect(r.status).toBe(503);
    const texto = await r.text();
    expect(texto).not.toContain(MVZ);
    expect(log.mock.calls.flat().join(" ")).not.toMatch(/persona1|Clave-Ficticia/);
    expect(await intentos()).toEqual([]);
  });

  it("sin LOGIN_HMAC_SECRET: 503 sin intentar el login", async () => {
    const sinSecreto = new Hono()
      .route("/api", authRoutes({ auth: { supabase: sb.supabase, marca: "kiron", intentos: { secreto: undefined } }, sesion: { seguro: true }, origenes: [] }))
      .onError((err, c) => (err instanceof HttpError ? c.json({ error: err.message }, err.status) : c.json({ error: "Error interno" }, 500)));
    const r = await sinSecreto.request(`${BASE}/api/auth/sesion`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/json" }, body: JSON.stringify({ email: MVZ, password: CLAVE }) });
    expect(r.status).toBe(503);
    expect(sb.supabase.iniciar).not.toHaveBeenCalled();
  });

  it("login desde otro origen: 403 (login CSRF) sin intentar el login", async () => {
    const r = await entrar(MVZ, CLAVE, { Origin: "https://malicioso.ficticio.test" });
    expect(r.status).toBe(403);
    expect(sb.supabase.iniciar).not.toHaveBeenCalled();
  });
});

describe("GET /api/auth/yo: sesión actual", () => {
  it("con la cookie del login: 200 SesionInfo", async () => {
    const c = cookiesDe(await entrar(MVZ, CLAVE));
    const r = await app.request(`${BASE}/api/auth/yo`, { headers: conCookies(c) });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ rol: "mvz", perfilCompleto: true, nombre: "Persona Ficticia", pendientes: ["telefono"] });
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("sin cookies o con un token inválido: 401 con el mensaje del contrato", async () => {
    for (const h of [{}, conCookies({ [SES]: "at-falso" })]) {
      const r = await app.request(`${BASE}/api/auth/yo`, { headers: h });
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ error: AUTH_MENSAJES.sinSesion });
    }
  });
});

describe("POST /api/auth/salir: cierre de sesión", () => {
  it("204, revoca la sesión en Supabase y borra las cookies; después /yo da 401", async () => {
    const c = cookiesDe(await entrar(MVZ, CLAVE));
    const r = await post("/api/auth/salir", undefined, conCookies(c));
    expect(r.status).toBe(204);
    expect(sb.supabase.revocar).toHaveBeenCalledWith("at-1");
    const sc = r.headers.getSetCookie();
    expect(sc).toHaveLength(2);
    for (const x of sc) expect(x).toContain("Max-Age=0");
    expect((await app.request(`${BASE}/api/auth/yo`, { headers: conCookies(c) })).status).toBe(401);
  });

  it("sin sesión: 204 igual, sin llamar a Supabase", async () => {
    const r = await post("/api/auth/salir");
    expect(r.status).toBe(204);
    expect(sb.supabase.revocar).not.toHaveBeenCalled();
  });

  it("desde otro origen con cookie: 403", async () => {
    const c = cookiesDe(await entrar(MVZ, CLAVE));
    expect((await post("/api/auth/salir", undefined, { ...conCookies(c), Origin: "https://malicioso.ficticio.test" })).status).toBe(403);
  });
});

describe("POST /api/auth/recuperar", () => {
  it("202 con el mismo mensaje exista o no la cuenta", async () => {
    const a = await post("/api/auth/recuperar", { email: MVZ });
    const b = await post("/api/auth/recuperar", { email: "nadie@ficticio.test" });
    expect([a.status, b.status]).toEqual([202, 202]);
    expect(await a.json()).toEqual({ mensaje: AUTH_MENSAJES.recuperacionEnviada });
    expect(await b.json()).toEqual({ mensaje: AUTH_MENSAJES.recuperacionEnviada });
    expect(sb.supabase.recuperar).toHaveBeenCalledWith(MVZ);
  });

  it("si Supabase falla responde igual 202", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const auth = crearAuthSupabase(
      () => ({ signInWithPassword: async () => ({ data: { user: null, session: null }, error: null }), resetPasswordForEmail: async () => ({ error: { status: 500, code: "unexpected_failure" } }), verifyOtp: async () => ({ data: { user: null, session: null }, error: null }), signUp: async () => ({ data: { user: null, session: null }, error: null }) }),
      () => ({ signOut: async () => ({ error: null }), updateUserById: async () => ({ error: null }) }),
    );
    const a = new Hono().route("/api", authRoutes({ auth: { supabase: auth, marca: "kiron" }, sesion: { seguro: true }, origenes: [] }));
    const r = await a.request(`${BASE}/api/auth/recuperar`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/json" }, body: JSON.stringify({ email: MVZ }) });
    expect(r.status).toBe(202);
  });

  it("correo inválido: 400", async () => {
    expect((await post("/api/auth/recuperar", { email: "no-es-correo" })).status).toBe(400);
  });
});

describe("Adaptador de Supabase (crearAuthSupabase)", () => {
  type Err = { status?: number; code?: string } | null;
  const login = (signIn: () => Promise<{ data: unknown; error: Err }>, reset: () => Promise<{ error: Err }> = async () => ({ error: null })) =>
    () => ({ signInWithPassword: signIn, resetPasswordForEmail: reset }) as never;
  const admin = (signOut: () => Promise<{ error: Err }> = async () => ({ error: null })) => () => ({ signOut }) as never;

  it("iniciar: sesión válida -> cuenta y tokens", async () => {
    const a = crearAuthSupabase(login(async () => ({ data: { user: { id: "u1" }, session: { access_token: "a", refresh_token: "r", expires_in: 1800 } }, error: null })), admin());
    expect(await a.iniciar(MVZ, CLAVE)).toEqual({ cuentaId: "u1", tokens: { accessToken: "a", refreshToken: "r", expiraEn: 1800 } });
  });

  it("iniciar: credenciales inválidas, correo sin confirmar o cuenta suspendida -> null", async () => {
    for (const e of [{ code: "invalid_credentials", status: 400 }, { code: "email_not_confirmed" }, { code: "user_banned" }, { status: 400 }]) {
      expect(await crearAuthSupabase(login(async () => ({ data: { user: null, session: null }, error: e })), admin()).iniciar(MVZ, CLAVE)).toBeNull();
    }
  });

  it("iniciar: red caída o 5xx -> 503 sin detalles", async () => {
    const casos = [
      login(async () => {
        throw new Error("fetch failed ficticio.supabase.co");
      }),
      login(async () => ({ data: { user: null, session: null }, error: { status: 500, code: "unexpected_failure" } })),
    ];
    for (const l of casos) {
      const e = await crearAuthSupabase(l, admin()).iniciar(MVZ, CLAVE).catch((x: unknown) => x);
      expect((e as HttpError).status).toBe(503);
      expect((e as HttpError).message).not.toContain("ficticio");
    }
  });

  it("revocar: usa scope local y nunca lanza; registra solo el código", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const signOut = vi.fn(async () => ({ error: null }));
    await crearAuthSupabase(login(async () => ({ data: {}, error: null })), () => ({ signOut }) as never).revocar("at-secreto-ficticio");
    expect(signOut).toHaveBeenCalledWith("at-secreto-ficticio", "local");
    await crearAuthSupabase(login(async () => ({ data: {}, error: null })), admin(async () => ({ error: { status: 500, code: "unexpected_failure" } }))).revocar("at-secreto-ficticio");
    await crearAuthSupabase(
      login(async () => ({ data: {}, error: null })),
      admin(async () => {
        throw new Error("at-secreto-ficticio rechazado");
      }),
    ).revocar("at-secreto-ficticio");
    const registros = log.mock.calls.flat().join(" ");
    expect(registros).toContain("[auth] no se pudo revocar la sesión (código unexpected_failure: Supabase Auth no disponible)");
    expect(registros).not.toContain("secreto-ficticio");
  });

  it("recuperar: nunca lanza y no registra el correo", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await crearAuthSupabase(
      login(
        async () => ({ data: {}, error: null }),
        async () => {
          throw new Error(`fallo con ${MVZ}`);
        },
      ),
      admin(),
    ).recuperar(MVZ);
    expect(log.mock.calls.flat().join(" ")).not.toContain("persona1");
  });
});

describe("Adaptador de Supabase: límite y restablecer", () => {
  type Err = { status?: number; code?: string } | null;
  const cliente = (p: { signIn?: () => Promise<{ data: unknown; error: Err }>; reset?: (...a: unknown[]) => Promise<{ error: Err }>; verify?: () => Promise<{ data: unknown; error: Err }> }) =>
    () =>
      ({
        signInWithPassword: p.signIn ?? (async () => ({ data: { user: null, session: null }, error: null })),
        resetPasswordForEmail: p.reset ?? (async () => ({ error: null })),
        verifyOtp: p.verify ?? (async () => ({ data: { user: null, session: null }, error: null })),
      }) as never;
  const admin = (p: { signOut?: (...a: unknown[]) => Promise<{ error: Err }>; update?: () => Promise<{ error: Err }> } = {}) =>
    () => ({ signOut: p.signOut ?? (async () => ({ error: null })), updateUserById: p.update ?? (async () => ({ error: null })) }) as never;

  it("iniciar: límite de peticiones de Supabase -> 429 (BloqueoError) con espera, no 503", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const error of [{ status: 429, code: "over_request_rate_limit" }, { status: 429 }]) {
      const e = await crearAuthSupabase(cliente({ signIn: async () => ({ data: { user: null, session: null }, error }) }), admin())
        .iniciar(MVZ, CLAVE)
        .catch((x: unknown) => x);
      expect(e).toBeInstanceOf(BloqueoError);
      expect((e as BloqueoError).reintentarEn).toBe(ESPERA_LIMITE_SUPABASE);
    }
  });

  it("recuperar: manda redirectTo a la página de restablecer", async () => {
    const reset = vi.fn(async () => ({ error: null }));
    await crearAuthSupabase(cliente({ reset }), admin(), { redirectTo: "https://kiron.ficticio.test/restablecer" }).recuperar(MVZ);
    expect(reset).toHaveBeenCalledWith(MVZ, { redirectTo: "https://kiron.ficticio.test/restablecer" });
  });

  it("verificarRecuperacion: válido -> cuenta, correo y token; vencido o usado -> null; límite -> 429; falla -> 503", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ok = crearAuthSupabase(cliente({ verify: async () => ({ data: { user: { id: "u1", email: MVZ }, session: { access_token: "at-r" } }, error: null }) }), admin());
    expect(await ok.verificarRecuperacion("t".repeat(56))).toEqual({ cuentaId: "u1", email: MVZ, accessToken: "at-r" });
    for (const error of [{ status: 403, code: "otp_expired" }, { status: 400 }, { status: 404 }]) {
      expect(await crearAuthSupabase(cliente({ verify: async () => ({ data: { user: null, session: null }, error }) }), admin()).verificarRecuperacion("t".repeat(56))).toBeNull();
    }
    const lim = await crearAuthSupabase(cliente({ verify: async () => ({ data: { user: null, session: null }, error: { status: 429, code: "over_request_rate_limit" } }) }), admin())
      .verificarRecuperacion("t".repeat(56))
      .catch((x: unknown) => x);
    expect(lim).toBeInstanceOf(BloqueoError);
    const caida = await crearAuthSupabase(cliente({ verify: async () => ({ data: { user: null, session: null }, error: { status: 500, code: "unexpected_failure" } }) }), admin())
      .verificarRecuperacion("t".repeat(56))
      .catch((x: unknown) => x);
    expect((caida as HttpError).status).toBe(503);
  });

  it("fijarPassword: política -> fuera_de_politica; otra falla -> 503; revocarTodas usa scope global", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await crearAuthSupabase(cliente({}), admin()).fijarPassword("u1", "Nueva-Clave-1")).toBe("ok");
    expect(await crearAuthSupabase(cliente({}), admin({ update: async () => ({ error: { status: 422, code: "weak_password" } }) })).fijarPassword("u1", "x")).toBe("fuera_de_politica");
    const e = await crearAuthSupabase(cliente({}), admin({ update: async () => ({ error: { status: 500 } }) }))
      .fijarPassword("u1", "Nueva-Clave-1")
      .catch((x: unknown) => x);
    expect((e as HttpError).status).toBe(503);
    const signOut = vi.fn(async () => ({ error: null }));
    await crearAuthSupabase(cliente({}), admin({ signOut })).revocarTodas("at-x");
    expect(signOut).toHaveBeenCalledWith("at-x", "global");
  });
});

describe("POST /api/auth/sesion: límite de Supabase", () => {
  it("429 con Retry-After y no cuenta como intento fallido", async () => {
    vi.mocked(sb.supabase.iniciar).mockRejectedValueOnce(new BloqueoError(ESPERA_LIMITE_SUPABASE));
    const r = await entrar(MVZ, CLAVE);
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe(String(ESPERA_LIMITE_SUPABASE));
    expect(await r.json()).toEqual({ error: AUTH_MENSAJES.demasiadosIntentos });
    expect(await intentos()).toEqual([]);
  });
});

describe("POST /api/auth/restablecer", () => {
  const NUEVA = "Nueva-Clave-Ficticia-1";
  const restablecer = (token: string, password = NUEVA, headers: Record<string, string> = {}) => post("/api/auth/restablecer", { token, password }, headers);
  const pendiente = () =>
    comoSuper(async () => (await t.pg.query<{ hash: string | null; migrado_en: Date | null }>("select hash, migrado_en from legado.password_legado where wp_id = 1")).rows[0]);

  it("enlace válido: 200, la nueva contraseña entra y se cierran todas las sesiones y las cookies", async () => {
    const antes = cookiesDe(await entrar(MVZ, CLAVE));
    const r = await restablecer(sb.enlace(MVZ), NUEVA, conCookies(antes));
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ mensaje: AUTH_MENSAJES.passwordRestablecida });
    expect(r.headers.get("cache-control")).toBe("no-store");
    for (const c of r.headers.getSetCookie()) expect(c).toMatch(/Max-Age=0/);
    /* La sesión abierta antes ya no sirve. */
    const yo = await app.request(`${BASE}/api/auth/yo`, { headers: conCookies(antes) });
    expect(yo.status).toBe(401);
    expect((await entrar(MVZ, CLAVE)).status).toBe(401);
    expect((await entrar(MVZ, NUEVA)).status).toBe(200);
  });

  it("la contraseña vieja de WordPress ya no entra ni pisa la nueva (hash descartado)", async () => {
    expect((await pendiente())?.hash).toBe(PHPASS);
    expect((await restablecer(sb.enlace(MIGRADO))).status).toBe(200);
    const fila = await pendiente();
    expect(fila?.hash).toBeNull();
    expect(fila?.migrado_en).not.toBeNull();
    expect((await entrar(MIGRADO, CLAVE_WP)).status).toBe(401);
    expect((await entrar(MIGRADO, NUEVA)).status).toBe(200);
  });

  it("enlace usado, desconocido o mal formado: 400 sin cambiar nada", async () => {
    const token = sb.enlace(MVZ);
    expect((await restablecer(token)).status).toBe(200);
    const usado = await restablecer(token, "Otra-Clave-Ficticia-2");
    expect(usado.status).toBe(400);
    expect(await usado.json()).toEqual({ error: AUTH_MENSAJES.enlaceInvalido });
    expect((await restablecer("x".repeat(40))).status).toBe(400);
    expect((await restablecer("no válido")).status).toBe(400);
    expect((await entrar(MVZ, NUEVA)).status).toBe(200);
  });

  it("contraseña fuera de política: 400 antes de canjear el enlace (el enlace sigue sirviendo)", async () => {
    const token = sb.enlace(MVZ);
    const r = await restablecer(token, "corta");
    expect(r.status).toBe(400);
    expect(sb.supabase.verificarRecuperacion).not.toHaveBeenCalled();
    expect((await restablecer(token)).status).toBe(200);
  });

  it("Supabase rechaza la contraseña: 400 pide otro enlace y no deja sesión abierta", async () => {
    vi.mocked(sb.supabase.fijarPassword).mockResolvedValueOnce("fuera_de_politica");
    const r = await restablecer(sb.enlace(MVZ));
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ error: AUTH_MENSAJES.passwordRechazada });
    expect(sb.supabase.revocarTodas).toHaveBeenCalledTimes(1);
    expect((await entrar(MVZ, CLAVE)).status).toBe(200);
  });

  it("si la base falla al descartar WordPress: 503 y la contraseña no cambia", async () => {
    const a = new Hono()
      .route(
        "/api",
        authRoutes({
          auth: { supabase: sb.supabase, marca: "kiron", intentos: { secreto: SECRETO }, descartarLegado: async () => { throw new HttpError(503, "Servicio no disponible. Intenta de nuevo en unos minutos."); } },
          sesion: { proveedor: sb.proveedor, seguro: true },
          origenes: [],
        }),
      )
      .onError((err, c) => (err instanceof HttpError ? c.json({ error: err.message }, err.status) : c.json({ error: "Error interno" }, 500)));
    const r = await a.request(`${BASE}/api/auth/restablecer`, {
      method: "POST",
      headers: { Origin: BASE, "Content-Type": "application/json" },
      body: JSON.stringify({ token: sb.enlace(MVZ), password: NUEVA }),
    });
    expect(r.status).toBe(503);
    expect(sb.supabase.fijarPassword).not.toHaveBeenCalled();
    expect(sb.supabase.revocarTodas).toHaveBeenCalledTimes(1);
    expect((await entrar(MVZ, CLAVE)).status).toBe(200);
  });

  it("origen ajeno: 403", async () => {
    expect((await restablecer(sb.enlace(MVZ), NUEVA, { Origin: "https://malicioso.ficticio.test" })).status).toBe(403);
  });
});

describe("POST /api/auth/registro y /api/auth/confirmar", () => {
  const NUEVA = "Nueva-Clave-Ficticia-1";
  let n = 0;
  /* Correo nuevo por prueba: las cuentas creadas quedan en la base de este archivo. */
  const correoNuevo = () => `registro${++n}@ficticio.test`;
  const datos = (email: string, extra: Record<string, unknown> = {}) => ({
    nombre: "  Persona   Ficticia Nueva ",
    email,
    password: NUEVA,
    cedula: "1234-567",
    nivel: "medico_veterinario",
    aceptaPrivacidad: true,
    ...extra,
  });
  const registrar = (body: unknown, headers: Record<string, string> = {}) => post("/api/auth/registro", body, headers);
  const confirmar = (token: string) => post("/api/auth/confirmar", { token });
  const perfil = (email: string) =>
    comoSuper(async () =>
      (
        await t.pg.query<{ nombre: string | null; cedula: string | null; nivel: string; rol: string; perfil_completo: boolean; privacidad_aceptada_en: Date | null }>(
          "select nombre, cedula, nivel, rol, perfil_completo, privacidad_aceptada_en from public.perfiles where cuenta_id = $1 and marca = 'kiron'",
          [ids[email]],
        )
      ).rows[0],
    );

  it("cuenta nueva: 202, perfil completo de médico con la fecha del aviso; no entra hasta confirmar", async () => {
    const correo = correoNuevo();
    const r = await registrar(datos(correo));
    expect(r.status).toBe(202);
    expect(await r.json()).toEqual({ mensaje: AUTH_MENSAJES.registroEnviado });
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(r.headers.getSetCookie()).toEqual([]);
    const p = await perfil(correo);
    expect(p).toMatchObject({ nombre: "Persona Ficticia Nueva", cedula: "1234567", nivel: "medico_veterinario", rol: "mvz", perfil_completo: true });
    expect(p?.privacidad_aceptada_en).not.toBeNull();
    expect((await entrar(correo, NUEVA)).status).toBe(401);
  });

  it("confirmar: abre la sesión con cookies, el token es de un solo uso y después entra con su contraseña", async () => {
    const correo = correoNuevo();
    await registrar(datos(correo, { cedula: null, nivel: "estudiante" }));
    const token = sb.enlaceAlta(correo)!;
    const r = await confirmar(token);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ rol: "mvz", perfilCompleto: true, nombre: "Persona Ficticia Nueva", pendientes: ["telefono"] });
    const cookies = cookiesDe(r);
    expect(cookies[SES]).toBeTruthy();
    expect((await app.request(`${BASE}/api/auth/yo`, { headers: conCookies(cookies) })).status).toBe(200);
    const otra = await confirmar(token);
    expect(otra.status).toBe(400);
    expect(await otra.json()).toEqual({ error: AUTH_MENSAJES.confirmacionInvalida });
    expect((await entrar(correo, NUEVA)).status).toBe(200);
  });

  it("correo que ya tenía cuenta: misma respuesta, manda instrucciones para entrar y no cambia nada", async () => {
    const antes = await perfil(MVZ);
    const r = await registrar(datos(MVZ, { nombre: "Otro Nombre" }));
    expect(r.status).toBe(202);
    expect(await r.json()).toEqual({ mensaje: AUTH_MENSAJES.registroEnviado });
    expect(sb.supabase.recuperar).toHaveBeenCalledWith(MVZ);
    expect(await perfil(MVZ)).toEqual(antes);
    expect((await entrar(MVZ, CLAVE)).status).toBe(200);
  });

  it("datos inválidos: 400 sin llamar a Supabase (sin aviso de privacidad, contraseña corta, cédula, nivel, nombre vacío)", async () => {
    const correo = correoNuevo();
    for (const extra of [
      { aceptaPrivacidad: false },
      { aceptaPrivacidad: undefined },
      { password: "corta" },
      { password: "ñ".repeat(37) },
      { cedula: "12345678901" },
      { nivel: "sin_dato" },
      { nivel: "admin" },
      { nombre: "   " },
      { email: "no-es-correo" },
    ]) {
      expect((await registrar(datos(correo, extra))).status).toBe(400);
    }
    expect(sb.supabase.registrar).not.toHaveBeenCalled();
  });

  it("no se puede elegir el rol: un campo rol extra se ignora y la cuenta es de médico", async () => {
    const correo = correoNuevo();
    expect((await registrar({ ...datos(correo), rol: "admin" })).status).toBe(202);
    expect((await perfil(correo))?.rol).toBe("mvz");
  });

  it("si el perfil no se creó al registrar, confirmar lo crea incompleto (se completa en Mi perfil)", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const a = new Hono()
      .route(
        "/api",
        authRoutes({
          auth: { supabase: sb.supabase, marca: "kiron", intentos: { secreto: SECRETO }, altaPerfil: async () => { throw new Error("base caída"); } },
          sesion: { proveedor: sb.proveedor, seguro: true },
          origenes: [],
        }),
      )
      .onError((err, c) => (err instanceof HttpError ? c.json({ error: err.message }, err.status) : c.json({ error: "Error interno" }, 500)));
    const correo = correoNuevo();
    const r = await a.request(`${BASE}/api/auth/registro`, { method: "POST", headers: { Origin: BASE, "Content-Type": "application/json" }, body: JSON.stringify(datos(correo)) });
    expect(r.status).toBe(202);
    expect(await perfil(correo)).toBeUndefined();
    const c = await confirmar(sb.enlaceAlta(correo)!);
    expect(c.status).toBe(200);
    expect(await c.json()).toEqual({ rol: "mvz", perfilCompleto: false, nombre: null, pendientes: ["nombre", "telefono"] });
    expect((await perfil(correo))?.privacidad_aceptada_en).not.toBeNull();
  });

  it("confirmar descarta la contraseña de WordPress pendiente de ese correo", async () => {
    const correo = correoNuevo();
    await comoSuper(async () => {
      await t.pg.query("insert into legado.usuarios (marca, wp_id, email) values ('kiron', 2, $1)", [correo]);
      await t.pg.query("insert into legado.password_legado (marca, wp_id, email, formato, hash) values ('kiron', 2, $1, 'phpass', $2)", [correo, PHPASS]);
    });
    await registrar(datos(correo));
    expect((await confirmar(sb.enlaceAlta(correo)!)).status).toBe(200);
    const fila = await comoSuper(async () => (await t.pg.query<{ hash: string | null }>("select hash from legado.password_legado where wp_id = 2")).rows[0]);
    expect(fila?.hash).toBeNull();
    expect((await entrar(correo, CLAVE_WP)).status).toBe(401);
  });

  it("confirmar con un token desconocido o mal formado: 400", async () => {
    expect((await confirmar("x".repeat(40))).status).toBe(400);
    expect((await confirmar("no válido")).status).toBe(400);
  });

  it("origen ajeno: 403", async () => {
    expect((await registrar(datos(correoNuevo()), { Origin: "https://malicioso.ficticio.test" })).status).toBe(403);
  });
});

describe("Adaptador de Supabase: registro y confirmación", () => {
  type Err = { status?: number; code?: string } | null;
  const cliente = (signUp: (...a: unknown[]) => Promise<{ data: unknown; error: Err }>, verify: (...a: unknown[]) => Promise<{ data: unknown; error: Err }> = async () => ({ data: { user: null, session: null }, error: null })) =>
    () => ({ signUp, verifyOtp: verify }) as never;
  const signOut = vi.fn(async () => ({ error: null }));
  const admin = () => ({ signOut }) as never;

  it("registrar: cuenta nueva manda emailRedirectTo a /confirmar", async () => {
    const signUp = vi.fn(async () => ({ data: { user: { id: "u9", identities: [{}] }, session: null }, error: null }));
    const a = crearAuthSupabase(cliente(signUp), admin, { confirmarTo: "https://kiron.ficticio.test/confirmar" });
    expect(await a.registrar(MVZ, CLAVE)).toEqual({ estado: "nueva", cuentaId: "u9" });
    expect(signUp).toHaveBeenCalledWith({ email: MVZ, password: CLAVE, options: { emailRedirectTo: "https://kiron.ficticio.test/confirmar" } });
  });

  it("registrar: cuenta sin identidades o user_already_exists -> existente", async () => {
    expect(await crearAuthSupabase(cliente(async () => ({ data: { user: { id: "falso", identities: [] }, session: null }, error: null })), admin).registrar(MVZ, CLAVE)).toEqual({ estado: "existente" });
    expect(await crearAuthSupabase(cliente(async () => ({ data: { user: null, session: null }, error: { status: 422, code: "user_already_exists" } })), admin).registrar(MVZ, CLAVE)).toEqual({ estado: "existente" });
  });

  it("registrar: contraseña débil -> fuera_de_politica; límite -> 429; 5xx -> 503", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await crearAuthSupabase(cliente(async () => ({ data: { user: null, session: null }, error: { status: 422, code: "weak_password" } })), admin).registrar(MVZ, CLAVE)).toEqual({ estado: "fuera_de_politica" });
    const limite = await crearAuthSupabase(cliente(async () => ({ data: { user: null, session: null }, error: { status: 429, code: "over_email_send_rate_limit" } })), admin).registrar(MVZ, CLAVE).catch((x: unknown) => x);
    expect(limite).toBeInstanceOf(BloqueoError);
    const falla = await crearAuthSupabase(cliente(async () => ({ data: { user: null, session: null }, error: { status: 500 } })), admin).registrar(MVZ, CLAVE).catch((x: unknown) => x);
    expect((falla as HttpError).status).toBe(503);
  });

  it("registrar: si el proyecto no pide confirmar correo, revoca la sesión que abrió signUp", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    signOut.mockClear();
    const a = crearAuthSupabase(cliente(async () => ({ data: { user: { id: "u9", identities: [{}] }, session: { access_token: "at-alta" } }, error: null })), admin);
    expect(await a.registrar(MVZ, CLAVE)).toEqual({ estado: "nueva", cuentaId: "u9" });
    expect(signOut).toHaveBeenCalledWith("at-alta", "local");
  });

  it("confirmar: verifyOtp tipo email y devuelve los tokens; enlace vencido -> null", async () => {
    const verify = vi.fn(async () => ({ data: { user: { id: "u9", email: MVZ }, session: { access_token: "a", refresh_token: "r", expires_in: 900 } }, error: null }));
    const a = crearAuthSupabase(cliente(async () => ({ data: {}, error: null }), verify), admin);
    expect(await a.confirmar("t".repeat(40))).toEqual({ cuentaId: "u9", email: MVZ, tokens: { accessToken: "a", refreshToken: "r", expiraEn: 900 } });
    expect(verify).toHaveBeenCalledWith({ token_hash: "t".repeat(40), type: "email" });
    const vencido = crearAuthSupabase(cliente(async () => ({ data: {}, error: null }), async () => ({ data: { user: null, session: null }, error: { status: 403, code: "otp_expired" } })), admin);
    expect(await vencido.confirmar("t".repeat(40))).toBeNull();
  });
});
