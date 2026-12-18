/* Panel de usuarios del administrador. Dos fuentes con el mismo contrato (UsuariosPagina, UsuarioDetalle):
   - Supabase (sesión real + DATABASE_URL): public.admin_usuarios, admin_resumen_usuarios y admin_usuario
     (20261216000000_admin_usuarios.sql). La edición escribe en public.perfiles como kiron_api, que solo puede cambiar
     nombre, cédula, nivel y perfil_completo: el rol no se toca desde aquí.
   - Memoria (demo, ADR-003): los alumnos de ejemplo del store.
   Nunca se devuelven hashes, teléfonos ni WhatsApp. */
import { sql } from "drizzle-orm";
import {
  DEMO_ADMIN,
  normalize,
  USUARIOS_POR_PAGINA,
  type AltaAdministrador,
  type AltaAdministradorRespuesta,
  type AltaUsuario,
  type AltaUsuarioRespuesta,
  type EliminarUsuarioRespuesta,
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
import { borrarAcademiaDeCuenta } from "../academia/persistencia";
import { invalidarCachePersonas } from "../academia/personas";
import { descartarPasswordLegado } from "../migracion/service";

type Marca = Env["MARCA"];

export interface OpcionesUsuarios {
  /* true = Supabase. Se evalúa en cada petición. */
  persistente?: () => boolean;
  marca?: Marca;
  /* Cambia correo y/o contraseña de la cuenta en Supabase Auth, confirmados y sin mandar correos (Editar usuario). */
  actualizarCuenta?: (cuentaId: string, cambios: { email?: string; password?: string }) => Promise<{ ok: true } | { ok: false; yaExiste: boolean; politica?: boolean }>;
  /* Crea una cuenta confirmada con esa contraseña en Supabase Auth (alta de administradores). */
  crearCuenta?: (email: string, password: string) => Promise<{ ok: true } | { ok: false; yaExiste: boolean; politica?: boolean }>;
  /* Borra la cuenta de Supabase Auth (cuando ya no le quedan perfiles). */
  borrarCuenta?: (cuentaId: string) => Promise<boolean>;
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
  siglas: string | null;
}

const aFila = (f: FilaBase): UsuarioFila => ({
  cuentaId: f.cuenta_id,
  correo: f.correo,
  nombre: f.nombre,
  cedula: f.cedula,
  nivel: f.nivel,
  siglas: f.siglas,
  rol: f.rol,
  perfilCompleto: f.perfil_completo,
  origen: f.origen,
  registro: fechaMx(f.registrado_en),
  ultimoAcceso: fechaMx(f.ultimo_acceso),
  wpPendiente: f.wp_pendiente,
});

/* ---------- Demo ---------- */
/* Administradores de demo, por instancia del store (resetStore los regresa al inicial). */
const adminsDemo = new WeakMap<object, Array<{ nombre: string | null; correo: string }>>();
const listaAdminsDemo = () => {
  const s = db();
  let l = adminsDemo.get(s);
  if (!l) adminsDemo.set(s, (l = [{ nombre: DEMO_ADMIN.name, correo: DEMO_ADMIN.email }]));
  return l;
};

/* Siglas capturadas en demo desde Usuarios > Editar. */
const siglasDemo = new WeakMap<object, string | null>();

const demoFilas = (): UsuarioFila[] => [
  ...listaAdminsDemo().map(
    (a, i): UsuarioFila => ({
      cuentaId: `demo-a${i + 1}`,
      correo: a.correo,
      nombre: a.nombre,
      cedula: null,
      nivel: "otro",
      siglas: null,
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
    siglas: siglasDemo.get(a) ?? null,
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
  const q = f.buscar?.trim() ? normalize(f.buscar.trim()) : "";
  if (q && !normalize(u.correo).includes(q) && !normalize(u.nombre ?? "").includes(q) && !normalize(u.cedula ?? "").includes(q) && normalize(u.siglas ?? "") !== q) return false;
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

/* Corrige nombre, cédula y siglas. El perfil queda completo con el nombre (misma regla que Mi perfil). El correo y la
   contraseña los cambia el administrador directamente en Supabase Auth, sin mandar correos; el legado de WordPress se
   sincroniza (public.admin_sincronizar_legado) para que la contraseña de WordPress no siga abriendo la cuenta. */
export const CORREO_EN_USO = "Ese correo ya lo usa otra cuenta.";
export const ACCESO_SIN_SERVICIO = "No se pudieron cambiar el correo o la contraseña. Intenta de nuevo en unos minutos.";

export async function editarUsuario(cuentaId: string, datos: UsuarioEdicion, o: OpcionesUsuarios = {}): Promise<UsuarioDetalle> {
  const correo = datos.correo?.trim().toLowerCase() || undefined;
  const password = datos.password || undefined;
  if (!usarBase(o)) {
    const m = /^demo-(a?)(\d+)$/.exec(cuentaId);
    const a = m ? (m[1] ? listaAdminsDemo() : db().alumnos)[Number(m[2]) - 1] : undefined;
    if (!a) throw notFound("Usuario no encontrado");
    if (correo && correo !== a.correo.toLowerCase()) {
      if (demoFilas().some((f) => f.correo.toLowerCase() === correo)) throw new HttpError(409, CORREO_EN_USO, { campos: ["correo"] });
      a.correo = correo;
    }
    a.nombre = datos.nombre;
    if (datos.siglas !== undefined) siglasDemo.set(a, datos.siglas);
    return detalleUsuario(cuentaId, o);
  }
  const antes = await detalleUsuario(cuentaId, o);
  const nuevoCorreo = correo && correo !== antes.correo.toLowerCase() ? correo : undefined;
  if (nuevoCorreo || password) {
    const r = o.actualizarCuenta ? await o.actualizarCuenta(cuentaId, { email: nuevoCorreo, password }) : { ok: false as const, yaExiste: false };
    if (!r.ok && r.yaExiste) throw new HttpError(409, CORREO_EN_USO, { campos: ["correo"] });
    if (!r.ok && r.politica) throw new HttpError(400, "La contraseña no cumple la política de seguridad.", { campos: ["password"] });
    if (!r.ok) throw new HttpError(503, ACCESO_SIN_SERVICIO);
    await withDb(async (base) => base.execute(sql`select public.admin_sincronizar_legado(${cuentaId}::uuid, ${nuevoCorreo ?? null}::text, ${!!password}::boolean)`));
  }
  const [r] = await withDb(async (base) =>
    filas<{ n: number }>(
      await base.execute(sql`
        update public.perfiles
           set nombre = ${datos.nombre}, cedula = ${datos.cedula}, nivel = coalesce(${datos.nivel ?? null}::text, nivel),
               siglas = case when ${datos.siglas !== undefined} then ${datos.siglas ?? null}::text else siglas end,
               perfil_completo = true
         where cuenta_id = ${cuentaId}::uuid and marca = ${marcaDe(o)}
        returning 1 as n`),
    ),
  );
  if (!r) throw notFound("Usuario no encontrado");
  invalidarCachePersonas(cuentaId);
  return detalleUsuario(cuentaId, o);
}

/* Alta de administradores, como un registro normal. Con Supabase: si el correo no tiene cuenta, la crea confirmada con la
   contraseña que da el administrador; si ya está registrado, le da permisos de administrador y conserva su contraseña.
   El rol lo asigna public.admin_alta_administrador. */
export const ALTA_SIN_SERVICIO = "No se pudo crear la cuenta. Intenta de nuevo en unos minutos.";
export const ALTA_SIN_PASSWORD = "Ese correo no tiene cuenta: escribe una contraseña para crearla.";
export const NO_ELIMINARSE = "No puedes eliminar tu propia cuenta.";
export const ULTIMO_ADMIN = "No se puede eliminar al único administrador.";
export const ELIMINAR_SIN_SERVICIO = "No se pudo eliminar la cuenta. Intenta de nuevo en unos minutos.";
export const NO_QUITARSE = "No puedes quitarte a ti mismo el rol de administrador.";
export const NO_ERA_ADMIN = "Esa cuenta no es administrador.";
export const ULTIMO_ADMIN_ROL = "No se puede quitar el rol al único administrador.";

export async function altaAdministrador(datos: AltaAdministrador, o: OpcionesUsuarios = {}): Promise<AltaAdministradorRespuesta> {
  const correo = datos.correo.trim().toLowerCase();
  if (!usarBase(o)) {
    const l = listaAdminsDemo();
    if (l.some((a) => a.correo === correo)) return { resultado: "ya_era_admin" };
    const alumnos = db().alumnos;
    const i = alumnos.findIndex((a) => a.correo.toLowerCase() === correo);
    if (i < 0 && !datos.password) throw new HttpError(400, ALTA_SIN_PASSWORD, { campos: ["password"] });
    /* En demo, al promoverlo deja la lista de usuarios y pasa a la de administradores. */
    const [alumno] = i >= 0 ? alumnos.splice(i, 1) : [];
    l.push({ nombre: alumno?.nombre ?? datos.nombre ?? null, correo });
    return { resultado: alumno ? "promovido" : "creado" };
  }
  const marca = marcaDe(o);
  const alta = async () =>
    (
      await withDb(async (base) =>
        filas<{ r: string }>(await base.execute(sql`select public.admin_alta_administrador(${marca}::text, ${correo}::text, ${datos.nombre ?? null}::text) as r`)),
      )
    )[0]?.r;
  let r = await alta();
  if (r === "sin_cuenta") {
    if (!datos.password) throw new HttpError(400, ALTA_SIN_PASSWORD, { campos: ["password"] });
    const c = o.crearCuenta ? await o.crearCuenta(correo, datos.password) : { ok: false as const, yaExiste: false };
    if (!c.ok && "politica" in c && c.politica) throw new HttpError(400, "La contraseña no cumple la política de seguridad.", { campos: ["password"] });
    if (!c.ok && !c.yaExiste) throw new HttpError(503, ALTA_SIN_SERVICIO);
    r = await alta();
  }
  if (r !== "creado" && r !== "promovido" && r !== "ya_era_admin") throw new HttpError(503, ALTA_SIN_SERVICIO);
  return { resultado: r };
}

/* Alta de un usuario con la contraseña que asigna el administrador; no manda correos. Un correo ya registrado en la marca
   es 409 y no se toca. Si solo tiene cuenta en otra marca, se le da acceso a esta y conserva su contraseña. */
export const CORREO_REGISTRADO = "Ese correo ya está registrado.";

export async function altaUsuario(datos: AltaUsuario, o: OpcionesUsuarios = {}): Promise<AltaUsuarioRespuesta> {
  const correo = datos.correo.trim().toLowerCase();
  const registrado = () => new HttpError(409, CORREO_REGISTRADO, { campos: ["correo"] });
  if (!usarBase(o)) {
    if (demoFilas().some((f) => f.correo.toLowerCase() === correo)) throw registrado();
    const alumno = { nombre: datos.nombre, correo, registro: fechaMx(new Date()) ?? "" };
    db().alumnos.push(alumno);
    if (datos.siglas) siglasDemo.set(alumno, datos.siglas);
    return { resultado: "creado" };
  }
  const alta = async () =>
    (
      await withDb(async (base) =>
        filas<{ r: string }>(
          await base.execute(
            sql`select public.admin_alta_usuario(${marcaDe(o)}::text, ${correo}::text, ${datos.nombre}::text, ${datos.cedula ?? null}::text, ${datos.siglas ?? null}::text) as r`,
          ),
        ),
      )
    )[0]?.r;
  const previo = await alta();
  if (previo === "ya_existe") throw registrado();
  if (previo === "creado") return { resultado: "vinculado" };
  const c = o.crearCuenta ? await o.crearCuenta(correo, datos.password) : { ok: false as const, yaExiste: false };
  if (!c.ok && "politica" in c && c.politica) throw new HttpError(400, "La contraseña no cumple la política de seguridad.", { campos: ["password"] });
  if (!c.ok && c.yaExiste) throw registrado();
  if (!c.ok) throw new HttpError(503, ALTA_SIN_SERVICIO);
  /* Solo vale la contraseña que asignó el administrador: se descarta la de WordPress que siguiera pendiente. */
  await descartarPasswordLegado(correo);
  if ((await alta()) !== "creado") throw new HttpError(503, ALTA_SIN_SERVICIO);
  return { resultado: "creado" };
}

/* Elimina a un usuario o administrador de la marca. Nadie se elimina a sí mismo ni al último administrador. Con Supabase
   borra el perfil de la marca y, si no le quedan perfiles en otras marcas, la cuenta (H-024 conserva los certificados). */
export async function eliminarUsuario(cuentaId: string, quien: string | null, o: OpcionesUsuarios = {}): Promise<EliminarUsuarioRespuesta> {
  if (quien && quien === cuentaId) throw new HttpError(409, NO_ELIMINARSE);
  const u = await detalleUsuario(cuentaId, o);
  if (u.rol === "admin") {
    const { resumen } = await listarUsuarios({ estado: "admin" }, o);
    if (resumen.admins <= 1) throw new HttpError(409, ULTIMO_ADMIN);
  }
  if (!usarBase(o)) {
    const m = /^demo-(a?)(\d+)$/.exec(cuentaId)!;
    (m[1] ? listaAdminsDemo() : db().alumnos).splice(Number(m[2]) - 1, 1);
    return { cuentaBorrada: true };
  }
  const [r] = await withDb(async (base) =>
    filas<{ quedan: number | null }>(await base.execute(sql`select public.admin_eliminar_perfil(${marcaDe(o)}::text, ${cuentaId}::uuid) as quedan`)),
  );
  if (r?.quedan === null || r?.quedan === undefined) throw notFound("Usuario no encontrado");
  /* Inscripciones, avance, intentos y puntos de esta marca (ADR-012). */
  await borrarAcademiaDeCuenta(cuentaId);
  invalidarCachePersonas(cuentaId);
  if (Number(r.quedan) > 0) return { cuentaBorrada: false };
  /* El perfil ya se borró; si la cuenta no se puede borrar ahora, se queda sin perfil y no puede entrar al panel. */
  const ok = o.borrarCuenta ? await o.borrarCuenta(cuentaId) : false;
  if (!ok) throw new HttpError(503, ELIMINAR_SIN_SERVICIO);
  return { cuentaBorrada: true };
}

/* Quita el rol de administrador: la cuenta vuelve a la lista de usuarios como médico, con sus datos y su contraseña.
   Con Supabase lo hace public.admin_quitar_administrador, que también impide dejar la marca sin administradores. */
export async function quitarAdministrador(cuentaId: string, quien: string | null, o: OpcionesUsuarios = {}): Promise<UsuarioDetalle> {
  if (quien && quien === cuentaId) throw new HttpError(409, NO_QUITARSE);
  const u = await detalleUsuario(cuentaId, o);
  if (u.rol !== "admin") throw new HttpError(409, NO_ERA_ADMIN);
  if (!usarBase(o)) {
    const l = listaAdminsDemo();
    if (l.length <= 1) throw new HttpError(409, ULTIMO_ADMIN_ROL);
    const [a] = l.splice(Number(/^demo-a(\d+)$/.exec(cuentaId)![1]) - 1, 1);
    const alumnos = db().alumnos;
    alumnos.push({ nombre: a!.nombre ?? a!.correo.split("@")[0]!, correo: a!.correo, registro: fechaMx(new Date()) ?? "" });
    return detalleUsuario(`demo-${alumnos.length}`, o);
  }
  const [r] = await withDb(async (base) =>
    filas<{ r: string | null }>(await base.execute(sql`select public.admin_quitar_administrador(${marcaDe(o)}::text, ${cuentaId}::uuid) as r`)),
  );
  if (!r?.r) throw notFound("Usuario no encontrado");
  if (r.r === "ultimo_admin") throw new HttpError(409, ULTIMO_ADMIN_ROL);
  if (r.r === "no_era_admin") throw new HttpError(409, NO_ERA_ADMIN);
  return detalleUsuario(cuentaId, o);
}
