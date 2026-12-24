/* Límite de peticiones por IP para las rutas públicas que se pueden abusar sin sesión (QA de seguridad 24/12/2026):
   login (adivinar contraseñas contra muchos correos), recuperar y registro (correos masivos que agotan la cuota de
   Supabase), reporte de farmacovigilancia (llenar la memoria) y verificación de folios (recorrer las constancias).

   En memoria, por proceso: basta para una sola instancia (Render). Con varias instancias hace falta guardarlo en la base.
   La IP sale del encabezado que pone el proxy (Vercel o Render). Sin ese encabezado (pruebas y desarrollo local, sin
   proxy) no se limita. El encabezado se puede falsificar para cambiar de cubeta, no para bloquear a otra persona: el
   límite por correo de intentos_login sigue aplicando. */
import type { Context, MiddlewareHandler } from "hono";

export const ipDe = (c: Context): string | null => {
  const v = c.req.header("x-vercel-forwarded-for") ?? c.req.header("x-forwarded-for") ?? c.req.header("x-real-ip");
  const ip = v?.split(",")[0]?.trim();
  return ip ? ip.slice(0, 64) : null;
};

interface Cubeta {
  n: number;
  hasta: number;
}

export function limitePorIp(max: number, ventanaMs: number, ahora: () => number = Date.now): MiddlewareHandler {
  const cubetas = new Map<string, Cubeta>();
  return async (c, next) => {
    const ip = ipDe(c);
    if (!ip) return next();
    const t = ahora();
    /* Limpieza perezosa: que el mapa no crezca sin tope con IPs que ya no vuelven. */
    if (cubetas.size > 5000) for (const [k, b] of cubetas) if (b.hasta <= t) cubetas.delete(k);
    const b = cubetas.get(ip);
    if (!b || b.hasta <= t) {
      cubetas.set(ip, { n: 1, hasta: t + ventanaMs });
      return next();
    }
    b.n += 1;
    if (b.n > max) {
      c.header("Retry-After", String(Math.ceil((b.hasta - t) / 1000)));
      return c.json({ error: "Demasiadas solicitudes. Espera unos minutos e inténtalo de nuevo." }, 429);
    }
    return next();
  };
}
