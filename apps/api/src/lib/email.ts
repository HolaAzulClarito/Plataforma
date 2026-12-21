/* Adaptador de envío de correos transaccionales (K-10 bienvenida y K-12 recordatorio de activación).
   Desacoplado del proveedor concreto: mientras el cliente define Resend o SMTP, usa el driver "registro" en memoria
   (sin registrar contraseñas en logs de consola). Para activar un proveedor real solo se inyecta o conecta aquí. */
import { randomBytes } from "node:crypto";

export interface EmailMessage {
  para: string;
  asunto: string;
  texto: string;
  html: string;
  tipo: "bienvenida" | "recordatorio_activacion";
}

export interface EmailDeliveryResult {
  enviado: boolean;
  proveedor: string;
  error?: string;
}

export interface EmailProvider {
  readonly nombre: string;
  send(msg: EmailMessage): Promise<EmailDeliveryResult>;
}

/* Contraseña temporal segura (12 caracteres: mayúsculas, minúsculas, dígitos y símbolo) sin caracteres ambiguos. */
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const SYMS = "!@#$%*";
const ALL = UPPER + LOWER + DIGITS + SYMS;

export function generarPasswordTemporal(): string {
  const bytes = randomBytes(16);
  const pick = (pool: string, i: number) => pool[bytes[i]! % pool.length]!;
  const chars = [
    pick(UPPER, 0),
    pick(LOWER, 1),
    pick(DIGITS, 2),
    pick(SYMS, 3),
    ...Array.from({ length: 8 }, (_, k) => pick(ALL, k + 4)),
  ];
  /* Barajado Fisher-Yates determinista con los bytes restantes. */
  for (let i = chars.length - 1; i > 0; i--) {
    const j = bytes[(i + 4) % bytes.length]! % (i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join("");
}

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* K-10: correo de bienvenida con usuario, contraseña temporal, link de inicio de sesión y opción de restablecer. */
export function correoBienvenida(opts: {
  correo: string;
  nombre: string;
  password: string;
  curso: string;
  webUrl: string;
}): EmailMessage {
  const base = opts.webUrl.replace(/\/+$/, "");
  const loginUrl = `${base}/`;
  const resetUrl = `${base}/restablecer`;
  const saludo = opts.nombre ? `Hola ${opts.nombre},` : "Hola,";
  const texto = [
    saludo,
    "",
    `Ya tienes acceso al curso "${opts.curso}" en la Academia Kirón.`,
    "",
    "Tus datos de acceso:",
    `Usuario: ${opts.correo}`,
    `Contraseña temporal: ${opts.password}`,
    "",
    `Inicia sesión aquí: ${loginUrl}`,
    `Si prefieres cambiar tu contraseña antes de entrar: ${resetUrl}`,
    "",
    "— Equipo de Academia Kirón",
  ].join("\n");

  const html = [
    `<p>${escHtml(saludo)}</p>`,
    `<p>Ya tienes acceso al curso <strong>${escHtml(opts.curso)}</strong> en la Academia Kirón.</p>`,
    `<p><strong>Tus datos de acceso:</strong><br/>Usuario: <code>${escHtml(opts.correo)}</code><br/>Contraseña temporal: <code>${escHtml(opts.password)}</code></p>`,
    `<p><a href="${escHtml(loginUrl)}">Iniciar sesión en la plataforma</a></p>`,
    `<p style="font-size:13px;color:#555">¿Prefieres elegir otra contraseña? <a href="${escHtml(resetUrl)}">Restablecer contraseña</a>.</p>`,
    `<p>— Equipo de Academia Kirón</p>`,
  ].join("");

  return {
    para: opts.correo,
    asunto: `Tus accesos a ${opts.curso} · Academia Kirón`,
    texto,
    html,
    tipo: "bienvenida",
  };
}

/* K-12: correo de recordatorio cuando el usuario asignado todavía no ingresa a activar su cuenta. */
export function correoRecordatorioActivacion(opts: {
  correo: string;
  nombre: string;
  curso: string;
  dias: number;
  webUrl: string;
}): EmailMessage {
  const base = opts.webUrl.replace(/\/+$/, "");
  const loginUrl = `${base}/`;
  const resetUrl = `${base}/restablecer`;
  const saludo = opts.nombre ? `Hola ${opts.nombre},` : "Hola,";
  const texto = [
    saludo,
    "",
    `Hace ${opts.dias === 1 ? "1 día" : `${opts.dias} días`} te asignamos acceso al curso "${opts.curso}" en la Academia Kirón, y todavía tienes pendiente activar tu cuenta.`,
    "",
    `Entra con tu correo (${opts.correo}) aquí: ${loginUrl}`,
    `Si no encuentras tu contraseña, puedes restablecerla en: ${resetUrl}`,
    "",
    "— Equipo de Academia Kirón",
  ].join("\n");

  const html = [
    `<p>${escHtml(saludo)}</p>`,
    `<p>Te asignamos acceso al curso <strong>${escHtml(opts.curso)}</strong> en la Academia Kirón y todavía tienes pendiente activar tu cuenta para empezar.</p>`,
    `<p><a href="${escHtml(loginUrl)}">Activar mi cuenta e iniciar sesión</a></p>`,
    `<p style="font-size:13px;color:#555">Si olvidaste tu contraseña, puedes crear una nueva en <a href="${escHtml(resetUrl)}">Restablecer contraseña</a>.</p>`,
    `<p>— Equipo de Academia Kirón</p>`,
  ].join("");

  return {
    para: opts.correo,
    asunto: `Activa tu cuenta para ver ${opts.curso} · Academia Kirón`,
    texto,
    html,
    tipo: "recordatorio_activacion",
  };
}

/* Driver por defecto mientras se configura un proveedor SMTP/Resend: registra envíos en memoria (últimos 200)
   sin exponer contraseñas en consola. */
const bandejaSalida: Array<Pick<EmailMessage, "para" | "asunto" | "tipo"> & { fecha: string }> = [];

export const outboxForTests = () => bandejaSalida;
export const clearOutboxForTests = () => {
  bandejaSalida.length = 0;
};

export const defaultEmailProvider: EmailProvider = {
  nombre: "registro",
  async send(msg) {
    bandejaSalida.unshift({ para: msg.para, asunto: msg.asunto, tipo: msg.tipo, fecha: new Date().toISOString() });
    if (bandejaSalida.length > 200) bandejaSalida.length = 200;
    return { enviado: true, proveedor: "registro" };
  },
};
