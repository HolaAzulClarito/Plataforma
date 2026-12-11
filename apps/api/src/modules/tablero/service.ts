/* Tablero del administrador con cifras reales (decisión del 11/12/2026).
   - Con sesión real y base de datos: médicos, registros a webinars y constancias salen de Supabase;
     las inscripciones, de la academia en memoria (ADR-012), solo de cuentas reales.
   - Sin base (demo): todo sale del store en memoria.
   Los meses se cuentan en hora del centro de México (UTC-6, sin horario de verano desde 2022). */
import { sql } from "drizzle-orm";
import { csvDocument, mxToIso, type ContadorTablero, type Dashboard } from "@kiron/shared";
import { env } from "../../env";
import { now } from "../../lib/clock";
import { withDb } from "../../lib/db";
import { esCuentaId } from "../../lib/usuario";
import { db } from "../../store";
import { allCourses } from "../cursos/service";
import { adminWebinars, NEXT_SLUG, type OpcionesWebinars } from "../webinars/service";

const MESES = 6;
const MX_MS = 6 * 3_600_000;
const pad2 = (n: number) => String(n).padStart(2, "0");
const filas = <T>(r: unknown): T[] => (Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] }).rows ?? []));

/* "AAAA-MM" de una fecha DD/MM/AAAA ("" si no es válida). */
const mesDeMx = (f: string): string => mxToIso(f).slice(0, 7);

/* Los últimos n meses, del más antiguo al actual. */
const ultimosMeses = (hoy: Date, n: number): string[] => {
  const mx = new Date(hoy.getTime() - MX_MS);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(mx.getUTCFullYear(), mx.getUTCMonth() - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
  });
};

/* Altas por mes ("AAAA-MM" -> n) a contador del tablero. */
const contador = (porMes: Map<string, number>, meses: string[]): ContadorTablero => ({
  total: [...porMes.values()].reduce((a, b) => a + b, 0),
  mes: porMes.get(meses[meses.length - 1]!) ?? 0,
  mesAnterior: porMes.get(meses[meses.length - 2]!) ?? 0,
});

const contar = (claves: string[]): Map<string, number> => {
  const m = new Map<string, number>();
  for (const k of claves) m.set(k, (m.get(k) ?? 0) + 1);
  return m;
};

const usarBase = (o: OpcionesWebinars): boolean => o.persistente?.() ?? false;

interface Fuentes {
  medicos: Map<string, number>;
  registros: Map<string, number>;
  constancias: Map<string, number>;
  perfilesIncompletos: number | null;
}

/* Supabase: altas agrupadas por mes. */
async function fuentesBase(marca: string): Promise<Fuentes> {
  const mesTs = (col: ReturnType<typeof sql>) => sql`to_char((${col} at time zone 'UTC') - interval '6 hours', 'YYYY-MM')`;
  const [medicos, incompletos, registros, constancias] = await withDb(async (base) => [
    filas<{ m: string; n: number }>(
      await base.execute(sql`select ${mesTs(sql`p.creado_en`)} as m, count(*)::int as n from public.perfiles p where p.marca = ${marca} and p.rol = 'mvz' group by 1`),
    ),
    filas<{ n: number }>(await base.execute(sql`select count(*)::int as n from public.perfiles p where p.marca = ${marca} and p.rol = 'mvz' and not p.perfil_completo`)),
    filas<{ m: string; n: number }>(
      await base.execute(sql`select ${mesTs(sql`r.registrado_en`)} as m, count(*)::int as n
        from public.webinar_registros r join public.webinars w on w.id = r.webinar_id where w.marca = ${marca} group by 1`),
    ),
    filas<{ m: string; n: number }>(
      await base.execute(sql`select to_char(c.fecha, 'YYYY-MM') as m, count(*)::int as n from public.constancias c
        where c.marca = ${marca} or c.marca is null group by 1`),
    ),
  ]);
  const mapa = (r: { m: string; n: number }[]) => new Map(r.map((x) => [x.m, Number(x.n)]));
  return { medicos: mapa(medicos), registros: mapa(registros), constancias: mapa(constancias), perfilesIncompletos: Number(incompletos[0]?.n ?? 0) };
}

/* Demo: el store en memoria. Los registros a webinars no tienen fecha: cuentan en el mes del webinar. */
function fuentesDemo(): Fuentes {
  const s = db();
  const fechaDe = new Map<string, string>([
    ...s.historial.map((h) => [h.slug, h.fecha] as const),
    ...s.webinarsNuevos.map((w) => [w.slug, w.fecha] as const),
    [NEXT_SLUG, s.webinar.date.split("-").reverse().join("/")],
  ]);
  const registros = contar(s.registros.map((r) => mesDeMx(fechaDe.get(r.slug) ?? "")).filter(Boolean));
  /* Los webinars de ejemplo traen sus registrados como cifra. */
  for (const h of s.historial) {
    const m = mesDeMx(h.fecha);
    if (m && h.registrados) registros.set(m, (registros.get(m) ?? 0) + h.registrados);
  }
  return {
    medicos: contar(s.alumnos.map((a) => mesDeMx(a.registro)).filter(Boolean)),
    registros,
    constancias: contar(s.constancias.map((c) => mesDeMx(c.fecha)).filter(Boolean)),
    perfilesIncompletos: null,
  };
}

export const dashboard = async (o: OpcionesWebinars = { asistenciaSimulada: true }): Promise<Dashboard> => {
  const s = db();
  const hoy = now();
  const meses = ultimosMeses(hoy, MESES);
  const real = usarBase(o);
  const f = real ? await fuentesBase(o.marca ?? env.MARCA) : fuentesDemo();

  /* Academia: con sesión real solo cuentas reales (las de ejemplo usan el nombre en vez del id). */
  const deCuenta = (u: string) => !real || esCuentaId(u);
  const inscripciones = s.inscripciones.filter((e) => deCuenta(e.u) && e.st !== "cancelled");
  const porMesInscr = contar(inscripciones.map((e) => mesDeMx(e.f)).filter(Boolean));

  const titulos = new Map(allCourses().map((r) => [r.course.slug, r.course.title]));
  const inscritos = contar(inscripciones.filter((e) => e.st === "approved").map((e) => e.s));
  const topCursos = [...inscritos.entries()]
    .map(([slug, n]) => ({ slug, titulo: titulos.get(slug) ?? slug, inscritos: n }))
    .sort((a, b) => b.inscritos - a.inscritos || a.titulo.localeCompare(b.titulo, "es"))
    .slice(0, 5);

  const proximosWebinars = (await adminWebinars(o)).nuevos
    .filter((w) => w.estado === "programado" || w.estado === "en_vivo")
    .sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio))
    .slice(0, 3)
    .map((w) => ({ slug: w.slug, titulo: w.titulo, fecha: w.fecha, hora: w.hora, registrados: w.registrados, enVivo: w.estado === "en_vivo" }));

  const inscripcionesPendientes = s.inscripciones.filter((e) => e.st === "pending").length;
  const mx = new Date(hoy.getTime() - MX_MS);
  return {
    ejemplo: !real,
    corte: `${pad2(mx.getUTCDate())}/${pad2(mx.getUTCMonth() + 1)}/${mx.getUTCFullYear()}`,
    medicos: contador(f.medicos, meses),
    inscripciones: contador(porMesInscr, meses),
    registrosWebinars: contador(f.registros, meses),
    constancias: contador(f.constancias, meses),
    porMes: meses.map((m) => ({ mes: m, registros: f.registros.get(m) ?? 0, inscripciones: porMesInscr.get(m) ?? 0, constancias: f.constancias.get(m) ?? 0 })),
    proximosWebinars,
    topCursos,
    pendientes: {
      inscripciones: inscripcionesPendientes,
      perfilesIncompletos: f.perfilesIncompletos,
    },
    cedulasPendientes: s.verificaciones.filter((v) => !v.verificado).length,
    inscripcionesPendientes,
  };
};

export const dashboardCsv = async (o?: OpcionesWebinars): Promise<string> => {
  const d = await dashboard(o);
  const fila = (nombre: string, c: ContadorTablero) => [nombre, String(c.total), String(c.mes), String(c.mesAnterior)];
  return csvDocument([
    [`Tablero Kirón al ${d.corte}${d.ejemplo ? " (datos del demo)" : ""}`],
    ["Indicador", "Total", "Mes en curso", "Mes anterior"],
    fila("Médicos registrados", d.medicos),
    fila("Inscripciones a cursos", d.inscripciones),
    fila("Registros a webinars", d.registrosWebinars),
    fila("Constancias emitidas", d.constancias),
    [],
    ["Mes", "Registros a webinars", "Inscripciones", "Constancias"],
    ...d.porMes.map((m) => [m.mes, String(m.registros), String(m.inscripciones), String(m.constancias)]),
  ]);
};
