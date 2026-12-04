/* Qué registrar cuando falla la base o Supabase Auth (visibilidad del 503 genérico).
   El cliente siempre recibe el mismo 503. En los registros va el código del error y, si se conoce, una pista fija de qué
   revisar. Nunca el mensaje del driver ni el de Supabase: pueden traer host, usuario, correo o datos de la consulta.

   Drizzle (0.45) envuelve los errores del driver en DrizzleQueryError, que no tiene `code`: el código real está en `cause`.
   Por eso antes los registros decían "código desconocido". */

const CODIGO_SEGURO = /^[A-Za-z0-9_]{1,64}$/;

/* Código del error (o de su causa, hasta 3 niveles). Si es de Supabase sin código, su estado HTTP. */
export const codigoError = (err: unknown): string => {
  let e: unknown = err;
  for (let i = 0; i < 4 && e !== null && typeof e === "object"; i++) {
    const { code, status, cause } = e as { code?: unknown; status?: unknown; cause?: unknown };
    if (typeof code === "string" && CODIGO_SEGURO.test(code)) return code;
    if (typeof status === "number" && Number.isInteger(status)) return String(status);
    e = cause;
  }
  return "desconocido";
};

const PISTAS_DB: Record<string, string> = {
  "28P01": "usuario o contraseña de DATABASE_URL rechazados",
  "28000": "rol no autorizado; en el pooler el usuario es kiron_api.<ref del proyecto>",
  "3D000": "la base de DATABASE_URL no existe",
  XX000: "error del pooler o interno de Postgres; revisa el usuario y el proyecto de DATABASE_URL",
  "42501": "permiso denegado a kiron_api; revisa que las migraciones de permisos estén aplicadas",
  "42P01": "tabla inexistente; revisa que las migraciones estén aplicadas en este proyecto",
  "42883": "función inexistente; revisa que las migraciones estén aplicadas en este proyecto",
  "3F000": "esquema inexistente; revisa que las migraciones estén aplicadas en este proyecto",
  ENOTFOUND: "no se encontró el host de DATABASE_URL",
  ECONNREFUSED: "conexión rechazada; revisa host y puerto de DATABASE_URL",
  ECONNRESET: "la conexión se cortó; revisa el puerto (6543) y TLS",
  CONNECT_TIMEOUT: "el host no respondió a tiempo; revisa red, host y puerto",
};

const pistaAuth = (codigo: string): string | undefined => {
  if (codigo === "401" || codigo === "403" || codigo === "invalid_api_key" || codigo === "no_authorization")
    return "llave rechazada; revisa que SUPABASE_SERVICE_ROLE_KEY sea la service_role (o sb_secret_) del mismo proyecto que SUPABASE_URL";
  if (codigo === "404") return "ruta no encontrada; revisa SUPABASE_URL";
  if (codigo === "429" || codigo === "over_request_rate_limit") return "límite de peticiones de Supabase Auth";
  if (/^5\d\d$/.test(codigo) || codigo === "unexpected_failure") return "Supabase Auth no disponible";
  return undefined;
};

const conPista = (codigo: string, pista?: string): string => (pista ? `${codigo}: ${pista}` : codigo);

/* "[db] consulta fallida (código 28P01: usuario o contraseña de DATABASE_URL rechazados)" */
export const registrarFallaDb = (err: unknown): void => {
  const c = codigoError(err);
  console.error(`[db] consulta fallida (código ${conPista(c, PISTAS_DB[c])})`);
};

/* "[auth] <qué> (código 401: llave rechazada; ...)" */
export const registrarFallaAuth = (que: string, err: unknown): void => {
  const c = codigoError(err);
  console.error(`[auth] ${que} (código ${conPista(c, pistaAuth(c))})`);
};
