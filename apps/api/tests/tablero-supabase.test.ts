/* Tablero con cifras reales (decisión del 11/12/2026): con base, médicos, registros a webinars y constancias salen de
   Supabase (PGlite como kiron_api). Solo datos ficticios. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { WebinarCreateRequest } from "@kiron/shared";
import { setClock } from "../src/lib/clock";
import { setDbForTests } from "../src/lib/db";
import { dashboard, dashboardCsv } from "../src/modules/tablero/service";
import { createWebinar, register, type OpcionesWebinars } from "../src/modules/webinars/service";
import { createTestDb, fakeAccount, type TestDb } from "./db/pglite";

let t: TestDb;
const o: OpcionesWebinars = { asistenciaSimulada: false, persistente: () => true, marca: "kiron", flyers: null, webBase: "https://web.ficticio.test" };
const webinar = (slug: string, fecha: string): WebinarCreateRequest => ({
  titulo: `Webinar ${slug}`,
  tituloEn: `Webinar ${slug}`,
  grado: "DRA.",
  ponente: "Ponente Ficticia",
  fecha,
  hora: "20:00",
  duracion: 90,
  umbral: 45,
  slug,
  modo: "zoom",
  zoom: "https://zoom.us/j/81234567890",
  publicado: true,
});

describe("tablero con Supabase", () => {
  beforeAll(async () => {
    t = await createTestDb();
    const [a, b, c] = [await fakeAccount(t.pg, 1), await fakeAccount(t.pg, 2), await fakeAccount(t.pg, 3)];
    /* Dos médicos de noviembre (uno sin perfil completo) y uno de diciembre; un administrador que no cuenta. */
    await t.pg.query(
      `insert into public.perfiles (cuenta_id, marca, nombre, perfil_completo, creado_en) values
        ($1, 'kiron', 'Ana Ficticia', true, '2026-11-10T18:00:00Z'),
        ($2, 'kiron', null, false, '2026-11-20T18:00:00Z'),
        ($3, 'kiron', 'Luis Ficticio', true, '2026-12-02T18:00:00Z')`,
      [a, b, c],
    );
    const admin = await fakeAccount(t.pg, 4);
    await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre, rol) values ($1, 'kiron', 'Equipo', 'admin')", [admin]);
    await t.pg.query(
      `insert into public.constancias (folio, cuenta_id, tipo, ref, titulo, fecha, origen, marca) values
        ('KI-2026-000901', $1, 'curso', 'oftalmologia', 'Oftalmología', '2026-10-05', 'academia', 'kiron'),
        ('KI-2026-000902', $2, 'curso', 'oftalmologia', 'Oftalmología', '2026-12-01', 'academia', 'kiron')`,
      [a, c],
    );
    await t.pg.exec("set role kiron_api");
    setDbForTests(t.db);
    setClock(() => new Date("2026-11-26T18:00:00Z"));
    await createWebinar(webinar("otitis", "2026-12-20"), o);
    for (const x of [a, b, c]) await register(x, "otitis", o);
    /* registrado_en lo pone la base (now()): se fijan dos en noviembre y uno en diciembre. La medianoche del 1/12 en
       México es 06:00 UTC: el registro de las 05:00 UTC cuenta en noviembre. */
    await t.pg.exec("reset role");
    await t.pg.query("update public.webinar_registros set registrado_en = '2026-11-15T18:00:00Z' where cuenta_id = $1", [a]);
    await t.pg.query("update public.webinar_registros set registrado_en = '2026-12-01T05:00:00Z' where cuenta_id = $1", [b]);
    await t.pg.query("update public.webinar_registros set registrado_en = '2026-12-05T18:00:00Z' where cuenta_id = $1", [c]);
    await t.pg.exec("set role kiron_api");
    setClock(() => new Date("2026-12-11T18:00:00Z"));
  }, 60_000);
  afterAll(async () => {
    setDbForTests(null);
    setClock(null);
    await t?.close();
  });

  it("cuenta médicos, registros y constancias por mes, en hora de México", async () => {
    const d = await dashboard(o);
    expect(d).toMatchObject({ ejemplo: false, corte: "11/12/2026" });
    expect(d.porMes.map((m) => m.mes)).toEqual(["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
    expect(d.medicos).toEqual({ total: 3, mes: 1, mesAnterior: 2 });
    expect(d.registrosWebinars).toEqual({ total: 3, mes: 1, mesAnterior: 2 });
    expect(d.constancias).toEqual({ total: 2, mes: 1, mesAnterior: 0 });
    expect(d.porMes.find((m) => m.mes === "2026-10")).toMatchObject({ constancias: 1, registros: 0 });
    expect(d.pendientes.perfilesIncompletos).toBe(1);
    expect(d.proximosWebinars).toEqual([{ slug: "otitis", titulo: "Webinar otitis", fecha: "20/12/2026", hora: "20:00", registrados: 3, enVivo: false }]);
  });

  it("el CSV lleva los totales y los meses", async () => {
    const csv = await dashboardCsv(o);
    expect(csv).toContain(`"Médicos registrados","3","1","2"`);
    expect(csv).toContain(`"2026-11","2","0","0"`);
    expect(csv).not.toContain("datos del demo");
  });

  it("K-41: filtra por mes y por rango de fechas en Supabase", async () => {
    const nov = await dashboard(o, { mes: "2026-11" });
    expect(nov.porMes.map((m) => m.mes)).toEqual(["2026-11"]);
    expect(nov.medicos.total).toBe(2);
    expect(nov.registrosWebinars.total).toBe(2);
    expect(nov.constancias.total).toBe(0);

    const octNov = await dashboard(o, { desde: "2026-10-01", hasta: "2026-11-30" });
    expect(octNov.porMes.map((m) => m.mes)).toEqual(["2026-10", "2026-11"]);
    expect(octNov.medicos.total).toBe(2);
    expect(octNov.constancias.total).toBe(1);
  });
});
