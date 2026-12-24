import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { compress } from "hono/compress";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { secureHeaders } from "hono/secure-headers";
import { AUTH_MENSAJES, DEMO_ROLE_HEADER, type HealthResponse } from "@kiron/shared";
import { env, urlWeb, type Env } from "./env";
import type { EmailProvider } from "./lib/email";
import { HttpError } from "./lib/http";
import { readRole, requireRole } from "./lib/demo-role";
import { originMatcher } from "./lib/origins";
import { readSession, requireSession, verificarOrigen, type OpcionesSesion, type SesionVars } from "./lib/session";
import { usuarioDemo, usuarioDeSesion } from "./lib/usuario";
import { authRoutes } from "./modules/auth/routes";
import type { OpcionesAuth } from "./modules/auth/service";
import { bannersAdminRoutes, bannersPublic } from "./modules/banners/routes";
import type { OpcionesBanners } from "./modules/banners/service";
import { crearAcademiaAdmin } from "./modules/academia/routes";
import { configurarPersistencia, persistenciaAcademia } from "./modules/academia/persistencia";
import { catalogoAdmin, catalogoPublic } from "./modules/catalogo/routes";
import { clubAdmin, clubMe, clubPublic } from "./modules/club/routes";
import { constanciasAdmin, constanciasMe, constanciasPublic } from "./modules/constancias/routes";
import type { OpcionesConstancias } from "./modules/constancias/service";
import { cursosAdmin, cursosPublic } from "./modules/cursos/routes";
import { demoPublic, demoReset } from "./modules/demo/routes";
import { editorAdmin } from "./modules/editor/routes";
import { farmacovigilanciaAdmin, farmacovigilanciaPublic } from "./modules/farmacovigilancia/routes";
import { examenesAdmin, examenesMe } from "./modules/examenes/routes";
import { crearInscripcionesAdmin, inscripcionesMe } from "./modules/inscripciones/routes";
import { medicosAdmin } from "./modules/medicos/routes";
import { paginasAdmin } from "./modules/paginas/routes";
import { perfilMe } from "./modules/perfil/routes";
import { plantillasAdmin } from "./modules/plantillas/routes";
import { progresoMe } from "./modules/progreso/routes";
import { tableroAdmin } from "./modules/tablero/routes";
import { usuariosAdmin } from "./modules/usuarios/routes";
import type { OpcionesUsuarios } from "./modules/usuarios/service";
import { webinarsAdmin, webinarsMe, webinarsPublic } from "./modules/webinars/routes";
import type { OpcionesWebinars } from "./modules/webinars/service";
import { hasDatabase } from "./lib/db";
import { codigoError } from "./lib/diagnostico";
import { limitePorIp } from "./lib/limite";
import { getSupabaseAdmin } from "./lib/supabase-admin";

const MIN = 60_000;

/* Lo que la app toma de la configuración. Las pruebas arman la app con otra configuración sin tocar process.env. */
export type ConfigApp = Pick<Env, "NODE_ENV" | "AUTH_MODE" | "ALLOWED_ORIGINS" | "MARCA"> & Partial<Pick<Env, "ADMIN_SIN_2FA" | "WEB_URL">>;
/* Solo pruebas: sustituyen Supabase Auth y el secreto del HMAC. En producción se usan los reales de env. */
export interface DepsApp {
  auth?: OpcionesAuth;
  sesion?: OpcionesSesion;
  /* Storage de flyers y URL de la web para los webinars. */
  webinars?: Partial<OpcionesWebinars>;
  usuarios?: Partial<OpcionesUsuarios>;
  /* Storage de los diseños de constancia. */
  constancias?: Partial<OpcionesConstancias>;
  /* Storage de los banners del inicio. */
  banners?: Partial<OpcionesBanners>;
  /* Proveedor de correos transaccionales (K-10, K-12). */
  email?: EmailProvider;
}

/* Prefijos: /api (público), /api/me (rol mvz) y /api/admin (rol admin). Ver packages/shared/src/api.ts.
   AUTH_MODE=demo (ADR-003): rol simulado en X-Demo-Role; /api/me es el médico de demo. Sin cambios respecto a la Etapa 1.
   AUTH_MODE=supabase (Etapa 2): sesión real en cookies (lib/session.ts), rutas /api/auth/* y PATCH /api/me/perfil.
     X-Demo-Role se ignora y /api/sesion y /api/demo/reset no existen. Todas las peticiones que escriben pasan por
     verificarOrigen. La sesión se valida solo donde se usa (/api/me, /api/admin y /api/cursos), no en todo el sitio público. */
export const ADMIN_REQUIERE_2FA = AUTH_MENSAJES.adminRequiere2fa;

export const crearApp = (e: ConfigApp, deps: DepsApp = {}) => {
  const allowOrigin = originMatcher(e.ALLOWED_ORIGINS);
  const real = e.AUTH_MODE === "supabase";
  /* Solo pruebas: admin sin doble factor (env.ts lo rechaza en producción). */
  const adminSin2fa = e.ADMIN_SIN_2FA === "si";
  const sesion: OpcionesSesion = { marca: e.MARCA, ...deps.sesion };
  const allowHeaders = real ? ["Content-Type"] : ["Content-Type", DEMO_ROLE_HEADER];
  /* Webinars y constancias en Supabase solo con sesión real y base de datos; en demo, en memoria (ADR-003). */
  /* Panel de usuarios: Supabase con sesión real y base de datos; en demo, los alumnos de ejemplo. */
  const usuarios: OpcionesUsuarios = {
    persistente: () => real && hasDatabase(),
    marca: e.MARCA,
    actualizarCuenta: async (id, cambios) => {
      const admin = getSupabaseAdmin();
      if (!admin) return { ok: false, yaExiste: false };
      try {
        const { error } = await admin.auth.admin.updateUserById(id, {
          ...(cambios.email ? { email: cambios.email, email_confirm: true } : {}),
          ...(cambios.password ? { password: cambios.password } : {}),
        });
        if (!error) return { ok: true };
        if (error.code === "weak_password") return { ok: false, yaExiste: false, politica: true };
        return { ok: false, yaExiste: error.code === "email_exists" || error.status === 422 };
      } catch {
        return { ok: false, yaExiste: false };
      }
    },
    /* Alta de administradores: cuenta confirmada con la contraseña que da el administrador. */
    crearCuenta: async (email, password) => {
      const admin = getSupabaseAdmin();
      if (!admin) return { ok: false, yaExiste: false };
      try {
        const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { origen: "plataforma", alta: "admin" } });
        if (!error) return { ok: true };
        if (error.code === "weak_password") return { ok: false, yaExiste: false, politica: true };
        return { ok: false, yaExiste: error.code === "email_exists" || error.status === 422 };
      } catch {
        return { ok: false, yaExiste: false };
      }
    },
    borrarCuenta: async (id) => {
      const admin = getSupabaseAdmin();
      if (!admin) return false;
      try {
        return !(await admin.auth.admin.deleteUser(id)).error;
      } catch {
        return false;
      }
    },
    ...deps.usuarios,
  };
  const webinars: OpcionesWebinars = { asistenciaSimulada: !real, persistente: () => real && hasDatabase(), marca: e.MARCA, ...deps.webinars };
  /* Academia persistente (ADR-012): inscripciones, avance, intentos y puntos de cuentas reales en Supabase. */
  configurarPersistencia({ persistente: () => real && hasDatabase(), marca: e.MARCA });
  /* Administración de constancias: misma fuente que webinars y constancias del médico. */
  const constancias: OpcionesConstancias = { persistente: webinars.persistente, marca: webinars.marca, ...deps.constancias };
  /* Banners del inicio: misma fuente que webinars. */
  const banners: OpcionesBanners = { persistente: webinars.persistente, marca: webinars.marca, webinars, ...deps.banners };

  const base = new Hono<SesionVars>()
    .use("*", secureHeaders())
    .use("/api/*", cors({ origin: (o) => allowOrigin(o), credentials: true, allowHeaders }))
    /* Las imágenes van como data URL (hasta 3 MB); 5 MB cubre el base64 con margen. */
    .use("/api/*", bodyLimit({ maxSize: 5 * 1024 * 1024, onError: (c) => c.json({ error: "El contenido es demasiado grande" }, 413) }))
    /* Límite por IP en lo público que se puede abusar sin sesión (lib/limite.ts, QA de seguridad 24/12/2026). */
    .use("/api/auth/sesion", limitePorIp(20, 15 * MIN))
    .use("/api/auth/recuperar", limitePorIp(5, 15 * MIN))
    .use("/api/auth/registro", limitePorIp(5, 15 * MIN))
    .use("/api/auth/restablecer", limitePorIp(10, 15 * MIN))
    .use("/api/auth/confirmar", limitePorIp(10, 15 * MIN))
    .use("/api/farmacovigilancia/reportes", limitePorIp(10, 60 * MIN))
    .use("/api/constancias/*", limitePorIp(60, MIN));

  /* Respuestas comprimidas. Sin Cache-Control para el navegador: algunas lecturas cambian con la sesión (p. ej. /api/cursos/:slug)
     y el administrador debe ver sus cambios al instante. Las lecturas repetidas las absorben la caché de la API y la de la web. */
  if (e.NODE_ENV !== "test") base.use("/api/*", compress());

  if (real) {
    base
      .use("/api/*", verificarOrigen(allowOrigin, sesion))
      .use("/api/me/*", readSession(sesion), requireSession("mvz"), usuarioDeSesion)
      .use("/api/admin/*", readSession(sesion), requireSession("admin"), async (c, next) => {
        /* Sin el interruptor, una sesión de admin que haya quedado abierta (cookie de renovación) tampoco pasa. */
        if (!adminSin2fa) return c.json({ error: ADMIN_REQUIERE_2FA }, 403);
        await next();
      })
      /* El detalle público de un curso muestra el temario a quien tiene sesión (ajuste "login" del administrador). */
      .use("/api/cursos/*", readSession(sesion))
      .route("/api", authRoutes({ auth: { marca: e.MARCA, adminSin2fa, ...deps.auth }, sesion, origenes: e.ALLOWED_ORIGINS }))
      .use("/api/*", persistenciaAcademia)
      .route("/api/me", perfilMe(e.MARCA));
  } else {
    base
      .use("/api/*", readRole)
      .use("/api/me/*", requireRole("mvz"), usuarioDemo)
      .use("/api/admin/*", requireRole("admin"))
      .route("/api", demoPublic)
      .route("/api", demoReset(e));
  }

  return base
    /* auth: modo de sesión de esta API (no es secreto). La web lo compara con su VITE_AUTH_MODE al arrancar y avisa si no
       coinciden, en vez de caer en silencio en el rol simulado o en un login que responde 404. */
    .get("/api/health", (c) => c.json({ ok: true, version: "2.5.0", auth: e.AUTH_MODE } satisfies HealthResponse))
    /* Público */
    .route("/api", catalogoPublic)
    .route("/api", cursosPublic)
    .route("/api", webinarsPublic(webinars))
    .route("/api", constanciasPublic(constancias))
    .route("/api", clubPublic)
    .route("/api", farmacovigilanciaPublic)
    .route("/api", bannersPublic(banners))
    /* Rol mvz */
    .route("/api/me", inscripcionesMe)
    .route("/api/me", progresoMe)
    .route("/api/me", examenesMe)
    .route("/api/me", constanciasMe(constancias))
    .route("/api/me", webinarsMe(webinars))
    .route("/api/me", clubMe)
    /* Administración */
    .route("/api/admin", cursosAdmin)
    .route("/api/admin", crearInscripcionesAdmin({ usuarios, email: deps.email, webUrl: urlWeb({ WEB_URL: e.WEB_URL, ALLOWED_ORIGINS: e.ALLOWED_ORIGINS }) ?? "https://kironmexico.com" }))
    .route("/api/admin", examenesAdmin)
    .route("/api/admin", crearAcademiaAdmin({ email: deps.email, webUrl: urlWeb({ WEB_URL: e.WEB_URL, ALLOWED_ORIGINS: e.ALLOWED_ORIGINS }) ?? "https://kironmexico.com" }))
    .route("/api/admin", plantillasAdmin)
    .route("/api/admin", constanciasAdmin(constancias))
    .route("/api/admin", editorAdmin)
    .route("/api/admin", farmacovigilanciaAdmin)
    .route("/api/admin", webinarsAdmin(webinars))
    .route("/api/admin", clubAdmin)
    .route("/api/admin", medicosAdmin)
    .route("/api/admin", usuariosAdmin(usuarios))
    .route("/api/admin", paginasAdmin)
    .route("/api/admin", tableroAdmin(webinars))
    .route("/api/admin", catalogoAdmin)
    .route("/api/admin", bannersAdminRoutes(banners))
    .notFound((c) => c.json({ error: "No encontrado" }, 404))
    .onError((err, c) => {
      if (err instanceof HttpError) return c.json({ error: err.message, ...err.extra }, err.status);
      /* JSON mal formado y otros errores del framework: se responde sin reflejar el contenido recibido. */
      if (err instanceof HTTPException) return c.json({ error: err.status === 400 ? "Solicitud inválida" : "Error en la solicitud" }, err.status);
      /* Solo el tipo y el código: el objeto completo puede traer correos o rutas (QA de seguridad 24/12/2026). */
      console.error("Error interno", err instanceof Error ? err.name : typeof err, codigoError(err)); // En producción: Sentry.
      return c.json({ error: "Error interno" }, 500);
    });
};

export const app = crearApp(env);
export type AppType = typeof app;
