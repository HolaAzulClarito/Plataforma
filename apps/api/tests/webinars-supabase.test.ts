/* Webinars con sesión real (20261209000000_webinars.sql): webinars y registros en Postgres (PGlite, como kiron_api) y el
   flyer en un Storage en memoria. Solo datos ficticios. */
import { WebinarCreateBody } from "../src/modules/webinars/schemas";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FACEBOOK_KIRON, type WebinarCreateRequest } from "@kiron/shared";
import { setClock } from "../src/lib/clock";
import { setDbForTests } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import { firmaImagen, type AlmacenFlyers } from "../src/modules/webinars/flyers";
import {
  adminWebinars,
  attend,
  BORRAR_CON_REGISTROS,
  CLOUDFLARE_NO_DISPONIBLE,
  createWebinar,
  CUENTA_ELIMINADA,
  deleteWebinar,
  getWebinar,
  GRABACION_PASADA,
  grabaciones,
  horarioMx,
  inicioUtc,
  listWebinars,
  myWebinar,
  nextWebinar,
  recordView,
  register,
  registrados,
  registradosDatos,
  setPublicado,
  SIN_NOMBRE,
  SLUG_CON_REGISTROS,
  updateWebinar,
  type OpcionesWebinars,
} from "../src/modules/webinars/service";
import { createTestDb, fakeAccount, type TestDb } from "./db/pglite";

/* 26/11/2026 12:00 en el centro de México. */
const AHORA = new Date("2026-11-26T18:00:00Z");
const PNG = "data:image/png;base64," + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]).toString("base64");
const GIF_DISFRAZADO = "data:image/png;base64," + Buffer.from("GIF89a-no-es-png").toString("base64");

let t: TestDb;
let ana: string;
let beto: string;
const comoSuper = async <T>(fn: () => Promise<T>) => {
  await t.pg.exec("reset role");
  try {
    return await fn();
  } finally {
    await t.pg.exec("set role kiron_api");
  }
};

/* Storage en memoria: ruta -> tipo. */
let archivos: Map<string, string>;
const almacen: AlmacenFlyers = {
  subir: async (ruta, f) => {
    archivos.set(ruta, f.mime);
  },
  borrar: async (ruta) => {
    archivos.delete(ruta);
  },
  url: (ruta) => `https://storage.ficticio.test/webinars/${ruta}`,
};
const o: OpcionesWebinars = { asistenciaSimulada: false, persistente: () => true, marca: "kiron", flyers: almacen, webBase: "https://web.ficticio.test" };

const base = (extra: Partial<WebinarCreateRequest> = {}): WebinarCreateRequest => ({
  titulo: "Dermatitis atópica",
  tituloEn: "Atopic dermatitis",
  subtitulo: "Casos clínicos",
  subtituloEn: "Clinical cases",
  grado: "DRA.",
  ponente: "Ponente Ficticia",
  fecha: "2026-12-10",
  hora: "20:00",
  duracion: 90,
  umbral: 45,
  slug: "dermatitis-atopica",
  modo: "youtube",
  youtube: "https://www.youtube.com/live/abcdefghijk",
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
  await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre) values ($1, 'kiron', 'Ana Ficticia López')", [ana]);
  await t.pg.query("insert into public.perfiles (cuenta_id, marca) values ($1, 'kiron')", [beto]);
  await t.pg.exec("set role kiron_api");
  setDbForTests(t.db);
}, 60_000);
afterAll(async () => {
  setClock(null);
  setDbForTests(undefined);
  await t.close();
});
beforeEach(async () => {
  archivos = new Map();
  setClock(() => AHORA);
  await comoSuper(() => t.pg.exec("delete from public.webinar_registros; delete from public.webinars;"));
});

describe("horario", () => {
  it("se captura en hora del centro de México (UTC-6) y se guarda en UTC", () => {
    expect(inicioUtc("2026-12-10", "20:00")).toBe("2026-12-11T02:00:00.000Z");
    expect(horarioMx("2026-12-11T02:00:00Z")).toEqual({ fecha: "2026-12-10", hora: "20:00" });
  });

  it("firma de imagen: JPG, PNG y WebP; nada más", () => {
    expect(firmaImagen(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
    expect(firmaImagen(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("png");
    expect(firmaImagen(new Uint8Array(Buffer.from("RIFF0000WEBPVP8 ")))).toBe("webp");
    expect(firmaImagen(new Uint8Array(Buffer.from("GIF89a")))).toBeNull();
    expect(firmaImagen(new Uint8Array(Buffer.from("<svg")))).toBeNull();
  });
});

describe("alta", () => {
  it("guarda en la base, sube el flyer a Storage y responde los datos del admin", async () => {
    const w = await createWebinar(base({ flyer: PNG }), o);
    expect(w).toMatchObject({
      slug: "dermatitis-atopica",
      fecha: "10/12/2026",
      hora: "20:00",
      inicio: "2026-12-10T20:00:00-06:00",
      estado: "programado",
      registrados: 0,
      asistentes: null,
      youtube: "https://youtu.be/abcdefghijk",
      landing: "https://web.ficticio.test/webinar/dermatitis-atopica",
      clave: "",
    });
    expect([...archivos.keys()]).toEqual([expect.stringMatching(/^kiron\/dermatitis-atopica-[0-9a-f]{8}\.png$/)]);
    expect(w.flyer).toBe(`https://storage.ficticio.test/webinars/${[...archivos.keys()][0]}`);
    const fila = await comoSuper(async () => (await t.pg.query<{ inicio: Date; youtube_id: string }>("select inicio, youtube_id from public.webinars")).rows[0]);
    expect(fila?.inicio.toISOString()).toBe("2026-12-11T02:00:00.000Z");
    expect(fila?.youtube_id).toBe("abcdefghijk");
    const lista = await adminWebinars(o);
    expect(lista).toMatchObject({ historial: [], cloudflare: false, landingBase: "https://web.ficticio.test/webinar/" });
    expect(lista.nuevos.map((x) => x.slug)).toEqual(["dermatitis-atopica"]);
  });

  it("rechaza Cloudflare (no conectado), fechas pasadas, dirección repetida y flyers que no son imagen", async () => {
    expect((await falla(createWebinar(base({ modo: "cloudflare", youtube: "" }), o))).message).toBe(CLOUDFLARE_NO_DISPONIBLE);
    expect((await falla(createWebinar(base({ fecha: "2026-11-26", hora: "11:00" }), o))).status).toBe(400);
    expect((await falla(createWebinar(base({ umbral: 100 }), o))).status).toBe(400);
    expect((await falla(createWebinar(base({ flyer: GIF_DISFRAZADO }), o))).status).toBe(400);
    await createWebinar(base(), o);
    expect((await falla(createWebinar(base(), o))).status).toBe(409);
    expect(archivos.size).toBe(0);
  });

  it("si la base rechaza el alta, el flyer no queda huérfano en Storage", async () => {
    /* Subtítulo solo en español: la API lo valida antes (esquema), la base lo vuelve a rechazar. */
    await expect(createWebinar(base({ flyer: PNG, subtituloEn: "" }), o)).rejects.toThrow();
    expect(archivos.size).toBe(0);
  });
});

describe("sitio público y médico", () => {
  it("borrador no es público; el alias proximo es el siguiente publicado que no ha terminado", async () => {
    await createWebinar(base({ slug: "borrador", publicado: false, fecha: "2026-12-01" }), o);
    await createWebinar(base({ slug: "despues", fecha: "2026-12-20" }), o);
    await createWebinar(base({ flyer: PNG }), o);
    expect((await falla(getWebinar(o, "borrador"))).status).toBe(404);
    expect((await listWebinars(o)).map((w) => w.slug).sort()).toEqual(["dermatitis-atopica", "despues"]);
    const n = await nextWebinar(o);
    expect(n).toMatchObject({ slug: "dermatitis-atopica", date: "2026-12-10", startsAt: "2026-12-10T20:00:00-06:00", dow: "Jueves", day: "10", month: "DICIEMBRE", time: "20:00 Hrs", deg: "DRA." });
    expect(n.img).toMatch(/^https:\/\/storage\.ficticio\.test\//);
    expect((await getWebinar(o, "proximo")).slug).toBe("dermatitis-atopica");
    /* En vivo sigue siendo el próximo; al terminar pasa al siguiente. */
    setClock(() => new Date("2026-12-11T02:30:00Z"));
    expect((await nextWebinar(o)).slug).toBe("dermatitis-atopica");
    setClock(() => new Date("2026-12-11T04:00:00Z"));
    expect((await nextWebinar(o)).slug).toBe("despues");
    setClock(() => new Date("2027-01-01T00:00:00Z"));
    expect((await falla(nextWebinar(o))).status).toBe(404);
  });

  it("registro idempotente con la cuenta real; asistencia aún no se mide; el concluido sin grabación no acepta registro", async () => {
    await createWebinar(base(), o);
    expect(await myWebinar(ana, "dermatitis-atopica", o)).toMatchObject({ registrado: false, youtube: "https://youtu.be/abcdefghijk", asistenciaDisponible: false });
    expect((await register(ana, "proximo", o)).registrado).toBe(true);
    expect(await register(ana, "dermatitis-atopica", o)).toMatchObject({ registrado: true, tardio: false, vista: null });
    expect((await adminWebinars(o)).nuevos[0]!.registrados).toBe(1);
    expect((await falla(attend(ana, "dermatitis-atopica", o))).status).toBe(409);
    setClock(() => new Date("2026-12-11T04:00:00Z"));
    expect((await adminWebinars(o)).nuevos[0]!.estado).toBe("concluido");
    /* Sin grabación no hay registro tardío (no habría qué ver para liberar la constancia). */
    expect((await falla(register(beto, "dermatitis-atopica", o))).status).toBe(409);
    expect((await adminWebinars(o)).nuevos[0]!.registrados).toBe(1);
  });

  it("registro tardío (23/12/2026): la constancia sale al ver el 85 % de la grabación; el registro a tiempo no cambia", async () => {
    await createWebinar(base(), o);
    await register(ana, "dermatitis-atopica", o);
    setClock(() => new Date("2026-12-11T04:00:00Z"));
    await updateWebinar("dermatitis-atopica", base({ grabacion: "https://youtu.be/zyxwvutsrqp" }), o);
    expect(await register(beto, "dermatitis-atopica", o)).toMatchObject({
      registrado: true,
      tardio: true,
      vista: null,
      constancia: null,
      puntos: 0,
      constanciaDesde: "2026-12-11T14:00:00.000Z",
    });
    expect((await adminWebinars(o)).nuevos[0]!.registrados).toBe(2);
    let t = Date.parse("2026-12-11T15:00:00Z");
    setClock(() => new Date(t));
    /* Registro a tiempo: constancia desde el día siguiente a las 8:00 a.m., sin medir nada. Su aviso no se guarda. */
    expect((await myWebinar(ana, "dermatitis-atopica", o)).constancia).toMatchObject({ tipo: "webinar", ref: "dermatitis-atopica" });
    expect(await recordView(ana, "dermatitis-atopica", { tramos: [[0, 20]], duracion: 3600 }, o)).toMatchObject({ tardio: false, vista: null });
    /* Tardío sin vista: no hay constancia aunque ya pasó el día siguiente. */
    expect((await myWebinar(beto, "dermatitis-atopica", o)).constancia).toBeNull();
    expect((await falla(recordView(beto, "dermatitis-atopica", { tramos: [[0, 20]], duracion: 1200 }, o))).status).toBe(400);
    expect((await recordView(beto, "dermatitis-atopica", { tramos: [[0, 20]], duracion: 3600 }, o)).vista).toEqual({
      segundos: 20,
      duracion: 3600,
      porcentaje: 0,
      suficiente: false,
    });
    /* La duración se fija con el primer aviso; adelantar no cuenta más que el tiempo real. */
    t += 30_000;
    expect((await recordView(beto, "dermatitis-atopica", { tramos: [[0, 3600]], duracion: 60 }, o)).vista).toMatchObject({ segundos: 55, duracion: 3600 });
    let st = await myWebinar(beto, "dermatitis-atopica", o);
    while (st.vista!.segundos < 3060) {
      expect(st.constancia).toBeNull();
      t += 110_000;
      st = await recordView(beto, "dermatitis-atopica", { tramos: [[0, st.vista!.segundos + 110]], duracion: 3600 }, o);
    }
    expect(st.vista!.suficiente).toBe(true);
    expect(st.constancia).toMatchObject({ tipo: "webinar", ref: "dermatitis-atopica" });
    expect((await myWebinar(beto, "dermatitis-atopica", o)).constancia!.folio).toBe(st.constancia!.folio);
  });
});

describe("edición, publicación y borrado", () => {
  it("edita datos y reemplaza el flyer (el anterior se borra de Storage)", async () => {
    await createWebinar(base({ flyer: PNG }), o);
    const antes = [...archivos.keys()][0]!;
    const w = await updateWebinar("dermatitis-atopica", base({ titulo: "Dermatitis atópica canina", flyer: PNG, grabacion: "https://youtu.be/zyxwvutsrqp" }), o);
    expect(w.titulo).toBe("Dermatitis atópica canina");
    expect(w.grabacion).toBe("https://youtu.be/zyxwvutsrqp");
    expect(archivos.has(antes)).toBe(false);
    expect(archivos.size).toBe(1);
    /* Omitido = se conserva; null = se quita. */
    expect((await updateWebinar("dermatitis-atopica", base(), o)).flyer).toBe(w.flyer);
    expect((await updateWebinar("dermatitis-atopica", base({ flyer: null }), o)).flyer).toBeNull();
    expect(archivos.size).toBe(0);
  });

  it("un webinar concluido se puede editar (p. ej. la grabación) sin exigir fecha futura", async () => {
    await createWebinar(base(), o);
    setClock(() => new Date("2026-12-20T00:00:00Z"));
    expect((await updateWebinar("dermatitis-atopica", base({ grabacion: "https://youtu.be/zyxwvutsrqp" }), o)).grabacion).toBe("https://youtu.be/zyxwvutsrqp");
    expect((await falla(updateWebinar("dermatitis-atopica", base({ fecha: "2026-12-12" }), o))).status).toBe(400);
  });

  it("la dirección cambia solo si nadie se ha registrado", async () => {
    await createWebinar(base(), o);
    expect((await updateWebinar("dermatitis-atopica", base({ slug: "dermatitis" }), o)).landing).toBe("https://web.ficticio.test/webinar/dermatitis");
    await register(ana, "dermatitis", o);
    expect((await falla(updateWebinar("dermatitis", base({ slug: "otra" }), o))).message).toBe(SLUG_CON_REGISTROS);
    expect((await falla(updateWebinar("no-existe", base(), o))).status).toBe(404);
  });

  it("publicar y despublicar; borrar solo sin registrados (y se lleva su flyer)", async () => {
    await createWebinar(base({ flyer: PNG }), o);
    expect((await setPublicado("dermatitis-atopica", false, o)).estado).toBe("borrador");
    expect((await falla(getWebinar(o, "dermatitis-atopica"))).status).toBe(404);
    await setPublicado("dermatitis-atopica", true, o);
    await register(ana, "dermatitis-atopica", o);
    expect((await falla(deleteWebinar("dermatitis-atopica", o))).message).toBe(BORRAR_CON_REGISTROS);
    await createWebinar(base({ slug: "sin-registros", flyer: PNG }), o);
    await deleteWebinar("sin-registros", o);
    expect((await adminWebinars(o)).nuevos.map((w) => w.slug)).toEqual(["dermatitis-atopica"]);
    expect(archivos.size).toBe(1);
  });
});

describe("registrados", () => {
  it("nombre del perfil, nunca el id; sin nombre y cuenta eliminada (H-024: el registro se conserva)", async () => {
    await createWebinar(base(), o);
    await register(ana, "dermatitis-atopica", o);
    await register(beto, "dermatitis-atopica", o);
    const lista = await registrados("dermatitis-atopica", o);
    expect(lista).toEqual(["Ana Ficticia López", SIN_NOMBRE]);
    expect(lista.join(" ")).not.toContain(ana);
    await comoSuper(() => t.pg.query("delete from auth.users where id = $1", [beto]));
    expect(await registrados("dermatitis-atopica", o)).toEqual(["Ana Ficticia López", CUENTA_ELIMINADA]);
    expect((await adminWebinars(o)).nuevos[0]!.registrados).toBe(2);
  });

  it("exportación con nombre, correo, teléfono y país (K-22); la cuenta eliminada va sin datos", async () => {
    await createWebinar(base(), o);
    /* beto se borró en la prueba anterior: aquí entra una cuenta nueva sin nombre. */
    const dani = await comoSuper(async () => {
      const id = await fakeAccount(t.pg, 7);
      await t.pg.query("insert into public.perfiles (cuenta_id, marca) values ($1, 'kiron')", [id]);
      return id;
    });
    await comoSuper(async () => {
      await t.pg.query("update public.perfiles set telefono = '+525500000011' where cuenta_id = $1", [ana]);
      await t.pg.query("insert into legado.usuarios (marca, wp_id, email, pais, cuenta_id) values ('kiron', 9101, 'persona1@ficticio.test', 'México', $1)", [ana]);
    });
    await register(ana, "dermatitis-atopica", o);
    await register(dani, "dermatitis-atopica", o);
    expect(await registradosDatos("dermatitis-atopica", o)).toEqual([
      { nombre: "Ana Ficticia López", correo: "persona1@ficticio.test", telefono: "+525500000011", pais: "México" },
      { nombre: SIN_NOMBRE, correo: "persona7@ficticio.test", telefono: null, pais: null },
    ]);
    await comoSuper(() => t.pg.query("delete from auth.users where id = $1", [dani]));
    expect((await registradosDatos("dermatitis-atopica", o))[1]).toEqual({ nombre: CUENTA_ELIMINADA, correo: null, telefono: null, pais: null });
    await comoSuper(() => t.pg.query("delete from legado.usuarios where wp_id = 9101"));
  });
});

describe("grabaciones (webinars anteriores)", () => {
  const pasada = (extra: Partial<WebinarCreateRequest> = {}) =>
    base({ tipo: "grabacion", fecha: "2026-10-15", hora: "20:00", slug: "otitis-externa", modo: "youtube", youtube: "", grabacion: "https://youtu.be/zyxwvutsrqp", ...extra });

  it("una grabación se da de alta con fecha pasada y su video; un evento futuro no aparece hasta concluir con grabación", async () => {
    const g = await createWebinar(pasada(), o);
    expect(g.estado).toBe("concluido");
    expect(g.youtube).toBe("https://youtu.be/zyxwvutsrqp");
    await createWebinar(base({ grabacion: "https://youtu.be/abcdefghijk" }), o);
    expect((await grabaciones(o)).map((x) => [x.slug, x.video])).toEqual([["otitis-externa", "zyxwvutsrqp"]]);
    /* El evento concluye: con grabación pasa a la lista, arriba por ser el más reciente. */
    setClock(() => new Date("2026-12-20T00:00:00Z"));
    expect((await grabaciones(o)).map((x) => x.slug)).toEqual(["dermatitis-atopica", "otitis-externa"]);
  });

  it("sin video o sin publicar no aparece; la grabación exige fecha pasada y enlace", async () => {
    await createWebinar(base({ fecha: "2026-12-01" }), o);
    setClock(() => new Date("2026-12-20T00:00:00Z"));
    await createWebinar(pasada({ publicado: false }), o);
    expect(await grabaciones(o)).toEqual([]);
    expect((await falla(createWebinar(pasada({ slug: "futura", fecha: "2026-12-25" }), o))).message).toBe(GRABACION_PASADA);
    /* Recién empezó: todavía no termina. */
    expect((await falla(createWebinar(pasada({ slug: "en-vivo", fecha: "2026-12-19", hora: "17:30" }), o))).message).toBe(GRABACION_PASADA);
  });
});

describe("categoría y especie (K-20)", () => {
  const pasada = (extra: Partial<WebinarCreateRequest> = {}) =>
    base({ tipo: "grabacion", fecha: "2026-10-15", hora: "20:00", slug: "pulgas", modo: "youtube", youtube: "", grabacion: "https://youtu.be/zyxwvutsrqp", ...extra });

  it("se guardan, salen en las grabaciones y en el admin, y se pueden vaciar", async () => {
    const a = await createWebinar(pasada({ categoria: "  Parasitología ", especie: "ambos" }), o);
    expect(a).toMatchObject({ categoria: "Parasitología", especie: "ambos" });
    expect((await grabaciones(o))[0]).toMatchObject({ categoria: "Parasitología", especie: "ambos" });
    await updateWebinar("pulgas", pasada({ categoria: "", especie: null }), o);
    expect((await adminWebinars(o)).nuevos[0]).toMatchObject({ categoria: "", especie: null });
    /* Sin los campos (clientes anteriores): sin categoría ni especie. */
    await updateWebinar("pulgas", pasada(), o);
    expect(await getWebinar(o, "pulgas")).toMatchObject({ categoria: "", especie: null });
  });

  it("la base solo acepta perro, gato o ambos", async () => {
    await createWebinar(pasada(), o);
    const fallaSql = (q: string) => comoSuper(() => t.pg.exec(q)).then(() => null, (e: Error) => e.message);
    expect(await fallaSql("update public.webinars set especie = 'conejo'")).toMatch(/webinars_especie_check/);
    expect(await fallaSql("update public.webinars set especie = 'gato'")).toBeNull();
  });

  it("la API rechaza otra especie y categorías de más de 60 caracteres", () => {
    expect(WebinarCreateBody.safeParse(pasada({ especie: "conejo" as never })).success).toBe(false);
    expect(WebinarCreateBody.safeParse(pasada({ categoria: "x".repeat(61) })).success).toBe(false);
    expect(WebinarCreateBody.safeParse(pasada({ categoria: "Dermatología", especie: "perro" })).success).toBe(true);
  });
});

describe("Zoom (decisión del 08/12/2026)", () => {
  const ZOOM = "https://us02web.zoom.us/j/81234567890?pwd=AbCdEf123";
  it("el admin ve la liga de Zoom; el sitio público y el médico nunca la reciben", async () => {
    const a = await createWebinar(base({ modo: "zoom", youtube: "", zoom: ZOOM }), o);
    expect(a).toMatchObject({ modo: "zoom", zoom: ZOOM, youtube: "" });
    const publicos = JSON.stringify([await listWebinars(o), await getWebinar(o, "dermatitis-atopica"), await nextWebinar(o), await register(ana, "dermatitis-atopica", o)]);
    expect(publicos).not.toContain("zoom.us");
    expect((await adminWebinars(o)).nuevos[0]!.zoom).toBe(ZOOM);
  });

  it("la base exige la liga en modo zoom y solo acepta ligas de zoom.us", async () => {
    await createWebinar(base({ modo: "zoom", youtube: "", zoom: ZOOM }), o);
    const fallaSql = (q: string) => comoSuper(() => t.pg.exec(q)).then(() => null, (e: Error) => e.message);
    expect(await fallaSql("update public.webinars set zoom_url = null")).toMatch(/webinars_zoom_check/);
    expect(await fallaSql("update public.webinars set zoom_url = 'https://zoom.evil.test/j/1'")).toMatch(/check/);
  });
});

describe("descripción del webinar (09/12/2026)", () => {
  it("se guarda en español e inglés, sale en las rutas públicas y se puede vaciar", async () => {
    const DESC = "Casos de dermatitis en perros.\n\nPara MVZ de pequeñas especies.";
    await createWebinar(base({ descripcion: DESC, descripcionEn: "Dermatitis cases in dogs." }), o);
    expect(await getWebinar(o, "dermatitis-atopica")).toMatchObject({
      descripcion: DESC,
      descripcionEn: "Dermatitis cases in dogs.",
    });
    await updateWebinar("dermatitis-atopica", base({ descripcion: "", descripcionEn: "" }), o);
    expect(await getWebinar(o, "dermatitis-atopica")).toMatchObject({ descripcion: "", descripcionEn: "" });
  });
});

describe("Facebook Live (aclaración del 09/12/2026)", () => {
  const FB = "https://www.facebook.com/kiron.laboratoriosoficial/";
  it("la liga la reciben el admin y quien está registrado; no sale en rutas públicas ni a quien no se registró", async () => {
    const a = await createWebinar(base({ modo: "facebook", youtube: "", facebook: FB }), o);
    expect(a).toMatchObject({ modo: "facebook", facebook: FB, zoom: "" });
    expect((await myWebinar(ana, "dermatitis-atopica", o)).transmision).toBeNull();
    expect((await register(ana, "dermatitis-atopica", o)).transmision).toBe(FB);
    expect((await myWebinar(beto, "dermatitis-atopica", o)).transmision).toBeNull();
    expect(JSON.stringify([await listWebinars(o), await getWebinar(o, "dermatitis-atopica"), await nextWebinar(o)])).not.toContain("facebook.com");
  });

  it("sin liga capturada se guarda la página oficial de Kirón (como en WordPress)", async () => {
    const a = await createWebinar(base({ modo: "facebook", youtube: "", facebook: "" }), o);
    expect(a.facebook).toBe(FACEBOOK_KIRON);
    expect((await register(ana, "dermatitis-atopica", o)).transmision).toBe(FACEBOOK_KIRON);
  });

  it("la base exige la liga en modo facebook y solo acepta ligas de Facebook", async () => {
    await createWebinar(base({ modo: "facebook", youtube: "", facebook: FB }), o);
    const fallaSql = (q: string) => comoSuper(() => t.pg.exec(q)).then(() => null, (e: Error) => e.message);
    expect(await fallaSql("update public.webinars set facebook_url = null")).toMatch(/webinars_facebook_check/);
    expect(await fallaSql("update public.webinars set facebook_url = 'https://facebook.evil.test/x'")).toMatch(/check/);
    expect(await fallaSql("update public.webinars set facebook_url = 'https://fb.watch/abc123/'")).toBeNull();
  });
});

describe("grado del ponente libre (09/12/2026)", () => {
  it("acepta mayúsculas con puntos y espacios; la base rechaza minúsculas y otros signos", async () => {
    const w = await createWebinar(base({ grado: "MV. MSC." }), o);
    const fallaSql = (q: string) => comoSuper(() => t.pg.exec(q)).then(() => null, (e: Error) => e.message);
    expect(w.grado).toBe("MV. MSC.");
    expect(await fallaSql("update public.webinars set grado = 'Dra.'")).toMatch(/webinars_grado_check/);
    expect(await fallaSql("update public.webinars set grado = 'DR-A'")).toMatch(/webinars_grado_check/);
    expect(await fallaSql("update public.webinars set grado = ''")).toBeNull();
    expect(await fallaSql("update public.webinars set grado = 'M. EN C.'")).toBeNull();
  });
});
