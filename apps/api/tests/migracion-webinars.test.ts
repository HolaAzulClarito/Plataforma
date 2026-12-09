/* Importador de webinars de WordPress (scripts/migracion/importar-webinars.mjs): limpieza de títulos, ponentes y
   descripciones, cruce con el export, hoja de revisión y carga contra las migraciones reales en PGlite con un Storage
   simulado. Solo datos ficticios. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FACEBOOK_KIRON } from "@kiron/shared";
import {
  buscarEnExport,
  cargar,
  corregirTitulo,
  fechaMx,
  htmlATexto,
  inicioDeFechaMx,
  limpiarDescripcion,
  ponenteDe,
  preparar,
  separarPonente,
  slugDe,
  validarFila,
  youtubeIdDe,
} from "../../../scripts/migracion/importar-webinars.mjs";
import { GuardaError } from "../../../scripts/migracion/guarda.mjs";
import { createTestDb, type TestDb } from "./db/pglite";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe("limpieza", () => {
  it("separa el grado del nombre, con siglas punteadas y M. en C.", () => {
    expect(separarPonente("MVZ. Msc. Dipl Ana Ficticia Pérez.")).toEqual({ grado: "MVZ. MSC. DIPL.", nombre: "Ana Ficticia Pérez" });
    expect(separarPonente("M.V.Z. Cert. Beto Ejemplo")).toEqual({ grado: "MVZ. CERT.", nombre: "Beto Ejemplo" });
    expect(separarPonente("M. en C. Carla Prueba")).toEqual({ grado: "M. EN C.", nombre: "Carla Prueba" });
    expect(separarPonente("Dra. Diana Demo")).toEqual({ grado: "DRA.", nombre: "Diana Demo" });
    expect(separarPonente("Ernesto Sin Grado")).toEqual({ grado: "", nombre: "Ernesto Sin Grado" });
    expect(ponenteDe(htmlATexto("<p>“Tema” Ponente: Fer Inline. Al término de la charla habrá constancia.</p>"))).toBe("Fer Inline");
    expect(ponenteDe(["Ponente", ": MVZ. Gina Partida Al término de la charla"])).toBe("MVZ. Gina Partida");
    expect(ponenteDe(["Presentador: Dr. Hugo Uno y Dr. Iván Dos."])).toBe("Dr. Hugo Uno y Dr. Iván Dos");
  });

  it("toma el ponente de su línea o de la siguiente, y la descripción quita tema, ponente, fecha y constancia", () => {
    const lineas = htmlATexto(
      `<!-- wp:freeform --><p><strong>Kirón te invita al Webinar Gratuito.</strong></p><p>Tema: Algo</p><p>Ponente:</p><p>MVZ Ana Ficticia</p>
       <p>Fecha: 1 de enero</p><p>A partir del jueves podrás descargar tu constancia.</p><p>No olvides compartir &amp; difundir.</p>`,
    );
    expect(ponenteDe(lineas)).toBe("MVZ Ana Ficticia");
    expect(limpiarDescripcion(lineas)).toBe("Kirón te invita al Webinar Gratuito.\n\nNo olvides compartir & difundir.");
  });

  it("corrige los errores conocidos de los títulos", () => {
    expect(corregirTitulo("ESUEMA DE VACUNACIÓN")).toBe("ESQUEMA DE VACUNACIÓN");
    expect(corregirTitulo("Enfermedad periontal")).toBe("Enfermedad periodontal");
    expect(corregirTitulo("DESCOMPRESIÓNCERVICAL VENTRAL")).toBe("DESCOMPRESIÓN CERVICAL VENTRAL");
    expect(corregirTitulo("Problema en embace mini")).toBe("Problema en envase mini");
  });

  it("slug, video, fechas del centro de México", () => {
    expect(slugDe("¿Antojo, hábito o problema?")).toBe("antojo-habito-o-problema");
    expect(slugDe("a".repeat(59) + "-bc")).toBe("a".repeat(59));
    expect(youtubeIdDe("https://www.youtube.com/watch?v=abcdefghijk&t=1")).toBe("abcdefghijk");
    expect(inicioDeFechaMx("15/12/2099 20:00")).toBe("2099-12-16T02:00:00.000Z");
    expect(fechaMx("2020-06-03T01:00:00Z")).toBe("02/06/2020 20:00");
  });

  it("cruce con el export: título exacto, el publicado si hay varios, o sin cruce", () => {
    const exp = [
      { wp_id: "1", titulo: "Webinar &amp; Uno", estado: "draft", inicio_utc: "" },
      { wp_id: "2", titulo: "Webinar & uno", estado: "publish", inicio_utc: "2021-01-13T02:00:00Z" },
    ];
    expect(buscarEnExport("WEBINAR & UNO", exp).fila?.wp_id).toBe("2");
    expect(buscarEnExport("Otro", exp)).toEqual({ fila: null, cruce: "sin cruce" });
  });
});

describe("preparar y cargar", () => {
  let dir: string;
  let t: TestDb;
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "webinars-"));
    const ant = join(dir, "anteriores");
    const prox = join(dir, "proximos");
    const exp = join(dir, "export");
    for (const d of [join(ant, "banners"), join(prox, "banners"), exp]) mkdirSync(d, { recursive: true });
    writeFileSync(join(ant, "banners", "uno.png"), PNG);
    writeFileSync(join(prox, "banners", "dos.png"), PNG);
    writeFileSync(
      join(ant, "cualquier-nombre.csv"),
      '﻿"Título","Video de YouTube","Banner (archivo en la carpeta banners)"\n"Webinar Uno","https://www.youtube.com/watch?v=abcdefghijk","uno.png"\n"webinar 2020","",""\n',
    );
    writeFileSync(
      join(prox, "proximos.csv"),
      '"Título","Descripción","Fecha inicio","Fecha fin","Banner (archivo en el ZIP)"\n"Webinar Dos","Invitación.\nPonente: Dra. Diana Demo\nFecha: 15 de diciembre","15/12/2099 20:00","16/12/2099 08:00","dos.png"\n',
    );
    writeFileSync(
      join(exp, "webinars.csv"),
      'wp_id,slug,titulo,estado,inicio_utc,descripcion_html\n10,webinar-uno,Webinar Uno,publish,2021-01-13T02:00:00Z,"<p>Ponente: MVZ. Ana Ficticia</p>"\n',
    );
    t = await createTestDb();
  }, 60_000);
  afterAll(async () => {
    rmSync(dir, { recursive: true, force: true });
    await t?.close();
  });

  it("escribe la hoja de revisión con fecha, slug y ponente del export; omite las filas sin video", () => {
    const r = preparar({ anteriores: join(dir, "anteriores"), proximos: join(dir, "proximos"), exportDir: join(dir, "export"), salida: join(dir, "salida") });
    expect(r.omitidas).toEqual(["webinar 2020"]);
    expect(r.filas.map((f: Record<string, string>) => [f.origen, f.slug, f.grado, f.ponente, f.inicio_utc])).toEqual([
      ["anterior", "webinar-uno", "MVZ.", "Ana Ficticia", "2021-01-13T02:00:00.000Z"],
      ["proximo", "webinar-dos", "DRA.", "Diana Demo", "2099-12-16T02:00:00.000Z"],
    ]);
    expect(readFileSync(r.archivo, "utf8")).toContain("webinar-uno");
  });

  it("valida toda la hoja antes de escribir: con un error no carga nada", async () => {
    const r = preparar({ anteriores: join(dir, "anteriores"), proximos: join(dir, "proximos"), exportDir: join(dir, "export"), salida: join(dir, "salida") });
    const malas = [{ ...r.filas[0]!, grado: "Dr." }, r.filas[1]!];
    expect(validarFila(malas[0]!)).toContain("grado inválido (mayúsculas y puntos, por ejemplo MVZ o DRA.)");
    const subidas: string[] = [];
    await expect(cargar({ filas: malas, consulta: async () => [], subir: async (ruta: string) => void subidas.push(ruta), log: () => {} })).rejects.toThrow(GuardaError);
    expect(subidas).toEqual([]);
  });

  it("carga en Postgres (grabación por YouTube y próximo por Facebook) y no toca lo que ya existe", async () => {
    const r = preparar({ anteriores: join(dir, "anteriores"), proximos: join(dir, "proximos"), exportDir: join(dir, "export"), salida: join(dir, "salida") });
    const subidas: string[] = [];
    const consulta = async (texto: string, params: unknown[]) => (await t.pg.query<Record<string, unknown>>(texto, params)).rows;
    const subir = async (ruta: string) => void subidas.push(ruta);
    expect(await cargar({ filas: r.filas, consulta, subir, log: () => {} })).toEqual({ nuevos: 2, actualizados: 0, existentes: 0 });
    const filas = (await t.pg.query<Record<string, unknown>>("select slug, modo, youtube_id, grabacion_id, facebook_url, grado, publicado, flyer_ruta from public.webinars order by slug")).rows;
    expect(filas).toMatchObject([
      { slug: "webinar-dos", modo: "facebook", youtube_id: null, facebook_url: FACEBOOK_KIRON, grado: "DRA.", publicado: true },
      { slug: "webinar-uno", modo: "youtube", youtube_id: "abcdefghijk", grabacion_id: "abcdefghijk", grado: "MVZ.", publicado: true },
    ]);
    expect(subidas).toHaveLength(2);
    expect(subidas.every((s) => /^kiron\/webinar-(uno|dos)-[0-9a-f]{8}\.png$/.test(s))).toBe(true);
    expect(await cargar({ filas: r.filas, consulta, subir, log: () => {} })).toEqual({ nuevos: 0, actualizados: 0, existentes: 2 });
    expect(subidas).toHaveLength(2);
  });
});

describe("grado por nombre", () => {
  it("si el mismo ponente aparece con grado en otro webinar, se toma ese", async () => {
    const { gradoEnOtroWebinar } = await import("../../../scripts/migracion/importar-webinars.mjs");
    const filas = [{ grado: "MVZ.", ponente: "Ana Ficticia y M. en C. Beto Ejemplo" }];
    expect(gradoEnOtroWebinar("Beto Ejemplo", filas)).toBe("M. EN C.");
    expect(gradoEnOtroWebinar("Nadie", filas)).toBe("");
  });
});
