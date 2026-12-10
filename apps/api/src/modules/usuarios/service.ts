/* Panel de usuarios del administrador. Dos fuentes con el mismo contrato (UsuariosPagina, UsuarioDetalle):
   - Supabase (sesión real + DATABASE_URL): public.admin_usuarios, admin_resumen_usuarios y admin_usuario
     (20261216000000_admin_usuarios.sql). La edición escribe en public.perfiles como kiron_api, que solo puede cambiar
     nombre, cédula, nivel y perfil_completo: el rol no se toca desde aquí.
   - Memoria (demo, ADR-003): los alumnos de ejemplo del store.
   Nunca se devuelven hashes, teléfonos ni WhatsApp. */
import { sql } from "drizzle-orm";
import {
  DEMO_ADMIN,
  USUARIOS_POR_PAGINA,
  type AltaAdministrador,
  type AltaAdministradorRespuesta,
  type EstadoUsuario,
  type NivelAcademico,
  type UsuarioDetalle,
  type UsuarioEdicion,
  type UsuarioFila,
  type UsuariosPagina,
  type UsuariosResumen,
} from "@kiron/shared";
import { env, type Env } from "../../env";
import { withDb } from "../../lib/db";
import { HttpError, notFound } from "../../lib/http";
import { db } from "../../store";

type Marca = Env["MARCA"];

export interface OpcionesUsuarios {
  /* true = Supabase. Se evalúa en cada petición. */
  persistente?: () => boolean;
  marca?: Marca;
  /* Manda el correo para restablecer la contraseña (por defecto, el de /api/auth/recuperar). */
  recuperar?: (email: string) => Promise<void>;
  /* Crea una cuenta confirmada y sin contraseña en Supabase Auth (alta de administradores). */
  crearCuenta?: (email: string) => Promise<{ ok: true } | { ok: false; yaExiste: boolean }>;
}

export interface FiltroUsuarios {
  buscar?: string;
  nivel?: NivelAcademico;
  estado?: EstadoUsuario;
  pagina?: number;
}

const usarBase = (o: OpcionesUsuarios) => o.persistente?.() ?? false;
const marcaDe = (o: OpcionesUsuarios): Marca => o.marca ?? env.MARCA;

/* db.execute devuelve un arreglo con postgres-js y { rows } con PGlite. */
const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

/* Fecha y hora de la base -> DD/MM/AAAA en el centro de México. */
const FECHA_MX = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", day: "2-digit", month: "2-digit", year: "numeric" });
export const fechaMx = (v: unknown): string | null => {
  if (v === null || v === undefined || v === "") return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : FECHA_MX.format(d);
};

interface FilaBase {
  cuenta_id: string;
  correo: string;
  nombre: string | null;
  cedula: string | null;
  nivel: NivelAcademico;
  rol: "mvz" | "admin";
  perfil_completo: boolean;
  origen: "wordpress" | "plataforma";
  registrado_en: unknown;
  ultimo_acceso: unknown;
  wp_pendiente: boolean;
}

const aFila = (f: FilaBase): UsuarioFila => ({
  cuentaId: f.cuenta_id,
  correo: f.correo,
  nombre: f.nombre,
  cedula: f.cedula,
  nivel: f.nivel,
  rol: f.rol,
  perfilCompleto: f.perfil_completo,
  origen: f.origen,
  registro: fechaMx(f.registrado_en),
  ultimoAcceso: fechaMx(f.ultimo_acceso),
  wpPendiente: f.wp_pendiente,
});

/* ---------- Demo ---------- */
/* Administradores de demo, por instancia del store (resetStore los regresa al inicial). */
const adminsDemo = new WeakMap<object, Array<{ nombre: string; correo: string }>>();
const listaAdminsDemo = () => {
  const s = db();
  let l = adminsDemo.get(s);
  if (!l) adminsDemo.set(s, (l = [{ nombre: DEMO_ADMIN.name, correo: DEMO_ADMIN.email }]));
  return l;
};

const demoFilas = (): UsuarioFila[] => [
  ...listaAdminsDemo().map(
    (a, i): UsuarioFila => ({
      cuentaId: `demo-a${i + 1}`,
      correo: a.correo,
      nombre: a.nombre,
      cedula: null,
      nivel: "otro",
      rol: "admin",
      perfilCompleto: true,
      origen: "plataforma",
      registro: null,
      ultimoAcceso: null,
      wpPendiente: false,
    }),
  ),
  ...db().alumnos.map((a, i): UsuarioFila => ({
    cuentaId: `demo-${i + 1}`,
    correo: a.correo,
    nombre: a.nombre,
    cedula: null,
    nivel: "medico_veterinario",
    rol: "mvz",
    perfilCompleto: true,
    origen: "plataforma",
    registro: a.registro,
    ultimoAcceso: null,
    wpPendiente: false,
  })),
];

const resumenDe = (lista: UsuarioFila[]): UsuariosResumen => ({
  total: lista.length,
  activos: lista.filter((u) => u.ultimoAcceso).length,
  wpPendiente: lista.filter((u) => u.wpPendiente).length,
  perfilIncompleto: lista.filter((u) => !u.perfilCompleto).length,
  admins: lista.filter((u) => u.rol === "admin").length,
  wordpress: lista.filter((u) => u.origen === "wordpress").length,
});

const cumple = (u: UsuarioFila, f: FiltroUsuarios): boolean => {
  const q = f.buscar?.trim().toLowerCase();
  if (q && !u.correo.toLowerCase().includes(q) && !(u.nombre ?? "").toLowerCase().includes(q) && u.cedula !== q) return false;
  if (f.nivel && u.nivel !== f.nivel) return false;
  switch (f.estado ?? "todos") {
    case "activos":
      return !!u.ultimoAcceso;
    case "sin_acceso":
      return !u.ultimoAcceso;
    case "wp_pendiente":
      return u.wpPendiente;
    case "perfil_incompleto":
      return !u.perfilCompleto;
    case "admin":
      return u.rol === "admin";
    case "medicos":
      return u.rol === "mvz";
    default:
      return true;
  }
};

/* ---------- Contrato ---------- */
export async function listarUsuarios(f: FiltroUsuarios, o: OpcionesUsuarios = {}): Promise<UsuariosPagina> {
  const pagina = Math.max(1, f.pagina ?? 1);
  const desde = (pagina - 1) * USUARIOS_POR_PAGINA;
  if (!usarBase(o)) {
    const todas = demoFilas();
    const lista = todas.filter((u) => cumple(u, f));
    return { filas: lista.slice(desde, desde + USUARIOS_POR_PAGINA), total: lista.length, pagina, porPagina: USUARIOS_POR_PAGINA, resumen: resumenDe(todas), demo: true };
  }
  const marca = marcaDe(o);
  return withDb(async (base) => {
    const lista = filas<FilaBase & { total: number | string }>(
      await base.execute(
        sql`select * from public.admin_usuarios(${marca}::text, ${f.buscar?.trim() || null}::text, ${f.nivel ?? null}::text, ${f.estado ?? "todos"}::text, ${USUARIOS_POR_PAGINA}::int, ${desde}::int)`,
      ),
    );
    const [r] = filas<Record<keyof UsuariosResumen | "perfil_incompleto" | "wp_pendiente", number | string>>(
      await base.execute(sql`select * from public.admin_resumen_usuarios(${marca}::text)`),
    );
    const n = (v: unknown) => Number(v ?? 0);
    return {
      filas: lista.map(aFila),
      total: n(lista[0]?.total),
      pagina,
      porPagina: USUARIOS_POR_PAGINA,
      resumen: {
        total: n(r?.total),
        activos: n(r?.activos),
        wpPendiente: n(r?.wp_pendiente),
        perfilIncompleto: n(r?.perfil_incompleto),
        admins: n(r?.admins),
        wordpress: n(r?.wordpress),
      },
      demo: false,
    };
  });
}

export async function detalleUsuario(cuentaId: string, o: OpcionesUsuarios = {}): Promise<UsuarioDetalle> {
  if (!usarBase(o)) {
    const u = demoFilas().find((x) => x.cuentaId === cuentaId);
    if (!u) throw notFound("Usuario no encontrado");
    return { ...u, ocupacionOriginal: null, ciudad: null, estado: null, pais: null, certificados: db().constancias.filter((c) => c.u === u.nombre).length, webinars: 0 };
  }
  const [d] = await withDb(async (base) =>
    filas<FilaBase & { ocupacion_original: string | null; ciudad: string | null; estado: string | null; pais: string | null; certificados: number | string; webinars: number | string }>(
      await base.execute(sql`select * from public.admin_usuario(${marcaDe(o)}::text, ${cuentaId}::uuid)`),
    ),
  );
  if (!d) throw notFound("Usuario no encontrado");
  return {
    ...aFila(d),
    ocupacionOriginal: d.ocupacion_original,
    ciudad: d.ciudad,
    estado: d.estado,
    pais: d.pais,
    certificados: Number(d.certificados),
    webinars: Number(d.webinars),
  };
}

/* Corrige nombre, cédula y nivel. El perfil queda completo con nombre y nivel (misma regla que Mi perfil). */
export async function editarUsuario(cuentaId: string, datos: UsuarioEdicion, o: OpcionesUsuarios = {}): Promise<UsuarioDetalle> {
  if (!usarBase(o)) {
    const m = /^demo-(a?)(\d+)$/.exec(cuentaId);
    const a = m ? (m[1] ? listaAdminsDemo() : db().alumnos)[Number(m[2]) - 1] : undefined;
    if (!a) throw notFound("Usuario no encontrado");
    a.nombre = datos.nombre;
    return detalleUsuario(cuentaId, o);
  }
  const [r] = await withDb(async (base) =>
    filas<{ n: number }>(
      await base.execute(sql`
        update public.perfiles
           set nombre = ${datos.nombre}, cedula = ${datos.cedula}, nivel = ${datos.nivel},
               perfil_completo = ${datos.nivel !== "sin_dato"}
         where cuenta_id = ${cuentaId}::uuid and marca = ${marcaDe(o)}
        returning 1 as n`),
    ),
  );
  if (!r) throw notFound("Usuario no encontrado");
  return detalleUsuario(cuentaId, o);
}

/* Correo para restablecer la contraseña. Útil para cuentas de WordPress que no recuerdan la suya. */
export async function restablecerUsuario(cuentaId: string, o: OpcionesUsuarios = {}): Promise<void> {
  const u = await detalleUsuario(cuentaId, o);
  if (!usarBase(o) || !o.recuperar) return;
  await o.recuperar(u.correo);
}

/* Alta de administradores. Con Supabase: si el correo no tiene cuenta, la crea (confirmada y sin contraseña) y le manda
   el correo para crear su contraseña; si ya es médico, lo promueve. El rol lo asigna public.admin_alta_administrador. */
export const ALTA_SIN_SERVICIO = "No se pudo crear la cuenta. Intenta de nuevo en unos minutos.";

export async function altaAdministrador(datos: AltaAdministrador, o: OpcionesUsuarios = {}): Promise<AltaAdministradorRespuesta> {
  const correo = datos.correo.trim().toLowerCase();
  if (!usarBase(o)) {
    const l = listaAdminsDemo();
    if (l.some((a) => a.correo === correo)) return { resultado: "ya_era_admin", correoEnviado: false };
    const alumno = db().alumnos.find((a) => a.correo.toLowerCase() === correo);
    l.push({ nombre: alumno?.nombre ?? datos.nombre, correo });
    return { resultado: alumno ? "promovido" : "creado", correoEnviado: false };
  }
  const marca = marcaDe(o);
  const alta = async () =>
    (
      await withDb(async (base) =>
        filas<{ r: string }>(await base.execute(sql`select public.admin_alta_administrador(${marca}::text, ${correo}::text, ${datos.nombre}::text) as r`)),
      )
    )[0]?.r;
  let r = await alta();
  let nueva = false;
  if (r === "sin_cuenta") {
    const c = o.crearCuenta ? await o.crearCuenta(correo) : { ok: false as const, yaExiste: false };
    if (!c.ok && !c.yaExiste) throw new HttpError(503, ALTA_SIN_SERVICIO);
    nueva = c.ok;
    r = await alta();
  }
  if (r !== "creado" && r !== "promovido" && r !== "ya_era_admin") throw new HttpError(503, ALTA_SIN_SERVICIO);
  let correoEnviado = false;
  if (nueva && o.recuperar) {
    await o.recuperar(correo);
    correoEnviado = true;
  }
  return { resultado: r, correoEnviado };
}
