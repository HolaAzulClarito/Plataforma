/* Verificación de contraseñas de WordPress (Etapa 2, Bloque 3). Port de servidor/password-wordpress.ts del paquete
   Kiron_Migracion_WordPress_v1_24-11-2026, sin "server-only": todo apps/api es servidor y ESLint impide importarlo
   desde apps/web y packages/shared.

   Formatos (conteo de Kirón del 24/11/2026):
   - phpass portable "$P$" (y "$H$", la misma variante de phpBB): MD5 iterado. La gran mayoría de las cuentas.
   - WordPress 6.8+ "$wp$2y$": bcrypt sobre base64(HMAC-SHA384(contraseña, "wp-sha384")).
   - bcrypt simple "$2y$", "$2a$", "$2b$": por si algún plugin lo dejó así.
   - MD5 simple (32 hex): cuentas muy antiguas o creadas por importación.

   Reglas:
   - Funciones puras: no leen la base ni el entorno, no lanzan excepciones y nunca registran contraseñas ni hashes.
   - Un hash desconocido, incompleto o corrupto devuelve false.
   - phpass y MD5 se comparan en tiempo constante (timingSafeEqual); bcrypt compara en tiempo constante por dentro.
   - Costo acotado: un hash corrupto con un costo enorme no puede dejar el servidor calculando minutos. */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";

export type FormatoWordPress = "wp_bcrypt" | "phpass" | "bcrypt" | "md5" | "desconocido";

const ITOA64 = "./0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/* Formas completas de cada hash. El prefijo decide el formato; la forma completa, si se puede verificar. */
const PHPASS_RE = /^\$[PH]\$[./0-9A-Za-z]{31}$/;
const BCRYPT_RE = /^\$2[aby]\$(\d{2})\$[./0-9A-Za-z]{53}$/;
const MD5_RE = /^[a-f0-9]{32}$/i;

/* Límites de costo. WordPress usa phpass con 2^13 iteraciones ("B") y bcrypt con costo 10 a 12. phpass admite hasta 2^30
   y bcrypt hasta 31; aquí se cortan antes: 2^20 iteraciones de MD5 o costo 16 de bcrypt ya son más de lo que WordPress
   genera. Un hash por encima se trata como corrupto (false). */
export const PHPASS_MAX_LOG2 = 20;
export const BCRYPT_MAX_COSTO = 16;

export function formatoDeHash(hash: string): FormatoWordPress {
  if (typeof hash !== "string") return "desconocido";
  if (/^\$wp\$2[aby]\$/.test(hash)) return "wp_bcrypt";
  if (hash.startsWith("$P$") || hash.startsWith("$H$")) return "phpass";
  if (/^\$2[aby]\$/.test(hash)) return "bcrypt";
  if (MD5_RE.test(hash)) return "md5";
  return "desconocido";
}

/* Igualdad en tiempo constante. Las longitudes distintas se descartan antes (timingSafeEqual exige el mismo largo);
   eso solo revela el largo, que en estos formatos es fijo y público. */
function iguales(a: string, b: string): boolean {
  const ba = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/* Codificación base64 propia de phpass (encode64 de class-phpass.php). */
function encode64(input: Buffer, count: number): string {
  let output = "";
  let i = 0;
  do {
    let value = input[i++]!;
    output += ITOA64[value & 0x3f];
    if (i < count) value |= input[i]! << 8;
    output += ITOA64[(value >> 6) & 0x3f];
    if (i++ >= count) break;
    if (i < count) value |= input[i]! << 16;
    output += ITOA64[(value >> 12) & 0x3f];
    if (i++ >= count) break;
    output += ITOA64[(value >> 18) & 0x3f];
  } while (i < count);
  return output;
}

/* crypt_private de phpass (modo portable, MD5 iterado). null si el hash no se puede verificar. */
function phpassCrypt(password: string, hash: string): string | null {
  if (!PHPASS_RE.test(hash)) return null;
  const countLog2 = ITOA64.indexOf(hash[3]!);
  if (countLog2 < 7 || countLog2 > PHPASS_MAX_LOG2) return null;
  let count = 1 << countLog2;
  const salt = hash.substring(4, 12);
  const pw = Buffer.from(password, "utf8");
  let digest = createHash("md5").update(Buffer.concat([Buffer.from(salt, "binary"), pw])).digest();
  do {
    digest = createHash("md5").update(Buffer.concat([digest, pw])).digest();
  } while (--count);
  return hash.substring(0, 12) + encode64(digest, 16);
}

/* bcrypt de PHP ($2y$) es el mismo algoritmo que $2b$; bcryptjs entiende $2a$ y $2b$. null si no se puede verificar. */
function bcryptCompatible(hash: string): string | null {
  const m = BCRYPT_RE.exec(hash);
  if (!m) return null;
  const costo = Number(m[1]);
  if (costo < 4 || costo > BCRYPT_MAX_COSTO) return null;
  return hash.replace(/^\$2y\$/, "$2b$");
}

async function verificarUna(password: string, hash: string): Promise<boolean> {
  switch (formatoDeHash(hash)) {
    case "wp_bcrypt": {
      const h = bcryptCompatible(hash.substring(3));
      if (!h) return false;
      const prehash = createHmac("sha384", "wp-sha384").update(password, "utf8").digest("base64");
      return bcrypt.compare(prehash, h);
    }
    case "bcrypt": {
      const h = bcryptCompatible(hash);
      return h ? bcrypt.compare(password, h) : false;
    }
    case "phpass": {
      const calculado = phpassCrypt(password, hash);
      return calculado !== null && iguales(calculado, hash);
    }
    case "md5":
      return iguales(createHash("md5").update(password, "utf8").digest("hex"), hash.toLowerCase());
    default:
      return false;
  }
}

/* true solo si la contraseña corresponde al hash. Nunca lanza: cualquier error o entrada inválida es false.
   WordPress recorta la contraseña al guardarla (wp_hash_password) pero no siempre al comparar: se prueba tal cual y
   recortada. */
export async function verificarPasswordWordPress(password: string, hash: string): Promise<boolean> {
  if (typeof password !== "string" || typeof hash !== "string" || !password || !hash) return false;
  const candidatos = [...new Set([password, password.trim()])].filter(Boolean);
  for (const pw of candidatos) {
    try {
      if (await verificarUna(pw, hash)) return true;
    } catch {
      /* Hash corrupto que la librería rechaza: equivale a no coincidir. Sin registrar nada. */
    }
  }
  return false;
}
