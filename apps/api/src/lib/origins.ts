/* Orígenes permitidos para CORS. Cada patrón es un origen exacto (https://kiron.mx) o lleva * en el host para cubrir
   los previews de Vercel (https://kiron-*.vercel.app). El * no cruza puntos: https://*.vercel.app no acepta a.b.vercel.app. */
const escape = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");

export function originMatcher(patterns: string[]): (origin: string) => string | null {
  const exact = new Set(patterns.filter((p) => !p.includes("*")));
  const wild = patterns.filter((p) => p.includes("*")).map((p) => new RegExp("^" + p.split("*").map(escape).join("[a-z0-9-]+") + "$", "i"));
  return (origin) => (origin && (exact.has(origin) || wild.some((r) => r.test(origin))) ? origin : null);
}
