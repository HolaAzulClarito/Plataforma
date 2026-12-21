/* Constancias de webinar con sesión real (20261211000000_constancias_webinars.sql): todo registrado a un webinar concluido
   recibe su constancia, haya entrado a Zoom o no (decisión del 08/12/2026). PGlite como kiron_api; solo datos ficticios. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FOLIO_RE, type WebinarCreateRequest } from "@kiron/shared";
import { setClock } from "../src/lib/clock";
import { setDbForTests } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import { myCertificateDocument, myCertificates, NOMBRE_PENDIENTE, SIN_DISENO, verifyFolio } from "../src/modules/constancias/service";
import { createWebinar, myWebinar, register, type OpcionesWebinars } from "../src/modules/webinars/service";
import { createTestDb, fakeAccount, type TestDb } from "./db/pglite";

/* 26/11/2026 12:00 en el centro de México. */
const ANTES = new Date("2026-11-26T18:00:00Z");
/* 11/12/2026: el webinar del 10/12/2026 20:00 (90 min) ya concluyó. */
const DESPUES = new Date("2026-12-11T18:00:00Z");

let t: TestDb;
let ana: string;
let beto: string;
let caro: string;
const comoSuper = async <T>(fn: () => Promise<T>) => {
  await t.pg.exec("reset role");
  try {
    return await fn();
  } finally {
    await t.pg.exec("set role kiron_api");
  }
};
const o: OpcionesWebinars = { asistenciaSimulada: false, persistente: () => true, marca: "kiron", flyers: null, webBase: "https://web.ficticio.test" };

const webinar = (extra: Partial<WebinarCreateRequest> = {}): WebinarCreateRequest => ({
  titulo: "Dermatitis atópica",
  tituloEn: "Atopic dermatitis",
  grado: "DRA.",
  ponente: "Ponente Ficticia",
  fecha: "2026-12-10",
  hora: "20:00",
  duracion: 90,
  umbral: 45,
  slug: "dermatitis-atopica",
  modo: "zoom",
  zoom: "https://zoom.us/j/81234567890",
  publicado: true,
  ...extra,
});
const falla = async (p: Promise<unknown>) => {
  const e = await p.catch((x: unknown) => x);
  expect(e).toBeInstanceOf(HttpError);
  return e as HttpError;
};

beforeAll(async () => {
  t = await createTestDb();
  ana = await fakeAccount(t.pg, 1);
  beto = await fakeAccount(t.pg, 2);
  caro = await fakeAccount(t.pg, 3);
  await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre) values ($1, 'kiron', 'Dra. Ana Ficticia López')", [ana]);
  await t.pg.query("insert into public.perfiles (cuenta_id, marca) values ($1, 'kiron')", [beto]);
  await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre) values ($1, 'kiron', 'Caro Ficticia')", [caro]);
  await t.pg.exec("set role kiron_api");
  setDbForTests(t.db);
}, 60_000);
afterAll(async () => {
  setClock(null);
  setDbForTests(undefined);
  await t.close();
});
beforeEach(async () => {
  setClock(() => ANTES);
  await comoSuper(() => t.pg.exec("delete from public.constancias; delete from public.webinar_registros; delete from public.webinars;"));
});

describe("emisión", () => {
  it("al concluir el webinar, cada registrado tiene su constancia (haya entrado o no); quien no se registró, no", async () => {
    await createWebinar(webinar(), o);
    await register(ana, "dermatitis-atopica", o);
    await register(beto, "dermatitis-atopica", o);
    expect(await myCertificates(ana, o)).toEqual([]);
    expect((await myWebinar(ana, "dermatitis-atopica", o)).constancia).toBeNull();

    setClock(() => DESPUES);
    const [c] = await myCertificates(ana, o);
    expect(c).toMatchObject({ tipo: "webinar", ref: "dermatitis-atopica", titulo: "Dermatitis atópica", fecha: "10/12/2026", origen: "webinar" });
    expect(c!.folio).toMatch(FOLIO_RE);
    expect(c!.folio.startsWith("KI-2026-")).toBe(true);
    /* Idempotente: el mismo folio en el panel y en la landing. */
    expect(await myCertificates(ana, o)).toEqual([c]);
    expect((await myWebinar(ana, "dermatitis-atopica", o)).constancia).toEqual(c);
    const [b] = await myCertificates(beto, o);
    expect(b!.folio).not.toBe(c!.folio);
    expect(await myCertificates(caro, o)).toEqual([]);
  });

  it("el título queda como estaba al emitirla aunque después se edite el webinar", async () => {
    await createWebinar(webinar(), o);
    await register(ana, "dermatitis-atopica", o);
    setClock(() => DESPUES);
    await myCertificates(ana, o);
    await comoSuper(() => t.pg.exec("update public.webinars set titulo = 'Otro título'"));
    expect((await myCertificates(ana, o))[0]!.titulo).toBe("Dermatitis atópica");
  });

  it("no mezcla marcas: un registro en otra marca no da constancia en esta", async () => {
    await createWebinar(webinar(), { ...o, marca: "petspharma" });
    await register(ana, "dermatitis-atopica", { ...o, marca: "petspharma" });
    setClock(() => DESPUES);
    expect(await myCertificates(ana, o)).toEqual([]);
    expect(await myCertificates(ana, { ...o, marca: "petspharma" })).toHaveLength(1);
  });

  it("kiron_api no puede escribir constancias directamente; solo emitirlas con la función", async () => {
    const e = await t.pg
      .query("insert into public.constancias (folio, cuenta_id, marca, tipo, ref, titulo, fecha, origen) values ('KI-2026-999999', $1, 'kiron', 'curso', 'x', 'X', '2026-12-01', 'academia')", [ana])
      .then(() => null, (x: Error) => x.message);
    expect(e).toMatch(/permission denied|row-level security/);
  });
});

describe("disponibilidad: día siguiente a las 8:00 a.m. (aclaración del 09/12/2026)", () => {
  it("al concluir todavía no hay constancia; el día siguiente a las 7:59 tampoco; a las 8:00 sí", async () => {
    await createWebinar(webinar(), o);
    await register(ana, "dermatitis-atopica", o);
    /* 10/12/2026 22:00 (ya concluyó, 20:00 + 90 min). */
    setClock(() => new Date("2026-12-11T04:00:00Z"));
    expect(await myCertificates(ana, o)).toEqual([]);
    const st = await myWebinar(ana, "dermatitis-atopica", o);
    expect(st.constancia).toBeNull();
    expect(st.constanciaDesde).toBe("2026-12-11T14:00:00.000Z");
    setClock(() => new Date("2026-12-11T13:59:00Z"));
    expect(await myCertificates(ana, o)).toEqual([]);
    setClock(() => new Date("2026-12-11T14:00:00Z"));
    expect(await myCertificates(ana, o)).toHaveLength(1);
  });

  it("un webinar de las 23:00 da constancia el día siguiente a las 8:00, no a la medianoche", async () => {
    await createWebinar(webinar({ hora: "23:00", duracion: 60, umbral: 30 }), o);
    await register(ana, "dermatitis-atopica", o);
    setClock(() => new Date("2026-12-11T13:00:00Z"));
    expect(await myCertificates(ana, o)).toEqual([]);
    setClock(() => new Date("2026-12-11T14:00:00Z"));
    expect(await myCertificates(ana, o)).toHaveLength(1);
  });
});

describe("documento y verificación", () => {
  const emitida = async () => {
    await createWebinar(webinar(), o);
    await register(ana, "dermatitis-atopica", o);
    await register(beto, "dermatitis-atopica", o);
    setClock(() => DESPUES);
    return { a: (await myCertificates(ana, o))[0]!, b: (await myCertificates(beto, o))[0]! };
  };

  it("sin diseño asignado no hay documento genérico; sin nombre pide completar el perfil; nadie descarga la de otra persona", async () => {
    const { a, b } = await emitida();
    expect(a.sinDiseno).toBe(true);
    const sin = await falla(myCertificateDocument(ana, a.folio, o));
    expect([sin.status, sin.message]).toEqual([409, SIN_DISENO]);
    expect((await falla(myCertificateDocument(beto, b.folio, o))).message).toBe(NOMBRE_PENDIENTE);
    expect((await falla(myCertificateDocument(caro, a.folio, o))).status).toBe(404);
  });

  it("verificación pública con nombre abreviado; tras borrar la cuenta la constancia sigue válida sin titular (H-024)", async () => {
    const { a } = await emitida();
    expect(await verifyFolio(a.folio, o)).toEqual({ folio: a.folio, titulo: "Dermatitis atópica", tipo: "webinar", fecha: "10/12/2026", titular: "A. López" });
    await comoSuper(() => t.pg.query("delete from auth.users where id = $1", [ana]));
    expect((await verifyFolio(a.folio, o)).titular).toBeNull();
    expect((await falla(verifyFolio("KI-2026-000000", o))).status).toBe(404);
  });
});

describe("diseños originales de Kirón (20261223000000_plantillas_constancia.sql)", () => {
  const conDisenos = { ...o, disenos: "https://almacen.ficticio.test/constancias" };
  const plantilla = (clave: string, tipo: "curso" | "webinar", ancho = 1275, alto = 1650) =>
    comoSuper(() =>
      t.pg.query(
        `insert into public.plantillas_constancia (marca, clave, nombre, tipo, imagen_ruta, ancho, alto, nombre_x, nombre_y, nombre_ancho, nombre_tam, nombre_peso, nombre_color)
         values ('kiron', $1, 'Diseño ficticio', $2, $3, $4, $5, 50, 34.5, 60, 24, 700, '#1f3f8f')
         on conflict do nothing`,
        [clave, tipo, `kiron/${clave}.jpg`, ancho, alto],
      ),
    );
  beforeEach(async () => comoSuper(() => t.pg.exec("delete from public.plantillas_constancia")));

  it("la emisión copia el diseño del webinar y el documento lo entrega con la imagen y solo el nombre, ya en formato", async () => {
    await plantilla("webinar_15567", "webinar");
    await createWebinar(webinar(), o);
    await comoSuper(() => t.pg.exec("update public.webinars set plantilla_constancia = 'webinar_15567'"));
    await register(caro, "dermatitis-atopica", o);
    await comoSuper(() => t.pg.query("update public.perfiles set nombre = 'MVZ CARO FICTICIA DE LA LUZ' where cuenta_id = $1", [caro]));
    setClock(() => DESPUES);
    const [c] = await myCertificates(caro, conDisenos);
    const d = await myCertificateDocument(caro, c!.folio, conDisenos);
    expect(d.imagen).toBe("https://almacen.ficticio.test/constancias/kiron/webinar_15567.jpg");
    expect(d.plantilla).toMatchObject({ id: "webinar_15567", orientacion: "vertical", aspecto: 0.7727 });
    expect(d.plantilla!.vars.nombre).toEqual({ x: 50, y: 34.5, size: 24, on: true, w: 60, peso: 700, color: "#1f3f8f" });
    expect(Object.entries(d.plantilla!.vars).filter(([, v]) => v.on).map(([k]) => k)).toEqual(["nombre"]);
    expect(d.datos.nombre).toBe("Caro Ficticia de la Luz");
    expect(c!.sinDiseno).toBeUndefined();
    /* Sin Storage configurado no hay diseño que mostrar: aún no disponible, nunca un documento genérico de ejemplo. */
    expect((await falla(myCertificateDocument(caro, c!.folio, { ...o, disenos: null }))).message).toBe(SIN_DISENO);
    await comoSuper(() => t.pg.query("update public.perfiles set nombre = 'Caro Ficticia' where cuenta_id = $1", [caro]));
  });

  it("constancia de curso migrada con folio de Tutor: se descarga con su diseño horizontal y se verifica", async () => {
    await plantilla("tutor_cb_34125", "curso", 1650, 1275);
    await comoSuper(() =>
      t.pg.query(
        "insert into public.constancias (folio, cuenta_id, marca, tipo, ref, titulo, fecha, origen, plantilla) values ('ab12cd34ef56ab78', $1, 'kiron', 'diplomado', 'diplomado-inmunologia', 'Diplomado de Inmunología', '2026-06-10', 'migrada', 'tutor_cb_34125')",
        [caro],
      ),
    );
    const d = await myCertificateDocument(caro, "ab12cd34ef56ab78", conDisenos);
    expect(d.plantilla).toMatchObject({ orientacion: "horizontal", aspecto: 1.2941 });
    expect(d.datos).toEqual({ nombre: "Caro Ficticia", curso: "Diplomado de Inmunología", fecha: "10/06/2026", folio: "ab12cd34ef56ab78" });
    expect((await verifyFolio("ab12cd34ef56ab78", o)).titular).toBe("C. Ficticia");
  });

  it("una constancia con diseño clásico de WordPress que no se exportó queda como aún no disponible", async () => {
    await comoSuper(() =>
      t.pg.query(
        "insert into public.constancias (folio, cuenta_id, marca, tipo, ref, titulo, fecha, origen, plantilla) values ('cd34ef56ab78cd90', $1, 'kiron', 'curso', 'oftalmologia-veterinaria', 'Oftalmología veterinaria', '2023-01-10', 'migrada', 'oftalmologia')",
        [caro],
      ),
    );
    expect((await falla(myCertificateDocument(caro, "cd34ef56ab78cd90", conDisenos))).message).toBe(SIN_DISENO);
  });
});
