import { Hono } from "hono";
import { z } from "zod";
import { DISENO_MAX_BYTES, esFolio, GRUPOS_CONSTANCIAS, normalizarFolio } from "@kiron/shared";
import { imageDataUrl, required } from "../../lib/schemas";
import { asignarDiseno, borrarDiseno, constanciaDeRef, crearDiseno, editarDiseno, listarDisenos, listarEmitidas, listarOpciones, quitarVertical, subirDisenoRef } from "./admin";
import { usuarioActual } from "../../lib/usuario";
import { v } from "../../lib/http";
import { documentoAdmin, myCertificateDocument, myCertificates, verifyFolio, type OpcionesConstancias } from "./service";

/* Acepta minúsculas y espacios alrededor, como el formulario de verificación del demo. */
/* KI-AAAA-NNNNNN o el folio de Tutor de las constancias de curso migradas. */
const FolioParam = z.object({ folio: z.string().max(80).transform(normalizarFolio).refine(esFolio, "Folio inválido") });
/* ?orientacion=vertical: la versión vertical del curso o webinar (decisión del 10/12/2026). */
const Orientacion = z.object({ orientacion: z.enum(["horizontal", "vertical"]).optional() });

export const constanciasPublic = (o: OpcionesConstancias) =>
  new Hono().get("/constancias/:folio", v("param", FolioParam), async (c) => c.json(await verifyFolio(c.req.valid("param").folio, o)));

export const constanciasMe = (o: OpcionesConstancias) =>
  new Hono()
    .get("/constancias", async (c) => c.json(await myCertificates(usuarioActual(c), o)))
    .get("/constancias/:folio", v("param", FolioParam), v("query", Orientacion), async (c) =>
      c.json(await myCertificateDocument(usuarioActual(c), c.req.valid("param").folio, o, c.req.valid("query").orientacion)),
    );

/* ---------- Administración (decisión del 10/12/2026): consultar, descargar y manejar diseños. Sin emitir ni revocar. ---------- */
const Grupo = z.object({ grupo: z.enum(GRUPOS_CONSTANCIAS as unknown as ["cursos", "webinars"]) });
const Clave = z.object({ clave: z.string().regex(/^[a-z0-9_]{1,60}$/) });
const FiltroEmitidas = z.object({
  buscar: z.string().max(120).optional(),
  ref: z.string().max(200).optional(),
  pagina: z.coerce.number().int().min(1).max(100000).optional(),
});
const Caja = z
  .object({
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    w: z.number().min(1).max(100),
    tam: z.number().min(4).max(120),
    peso: z.number().int().min(100).max(900),
    color: z.string().regex(/^#[0-9a-f]{6}$/),
  })
  .partial();
const AltaDiseno = z.object({
  nombre: required(200),
  imagen: imageDataUrl(["jpeg", "png", "webp"], DISENO_MAX_BYTES),
  ancho: z.number().int().min(100).max(5000),
  alto: z.number().int().min(100).max(5000),
});
const EdicionDiseno = z.object({ nombre: required(200).optional(), caja: Caja.optional() });
const Usos = z.object({ refs: z.array(z.string().min(1).max(200)).max(500) });
const GrupoRef = Grupo.extend({ ref: z.string().min(1).max(200) });
const GrupoRefOrientacion = GrupoRef.extend({ orientacion: z.enum(["horizontal", "vertical"]) });
const AltaDisenoRef = AltaDiseno.omit({ nombre: true });

/* Las rutas fijas (folio/…, disenos/…) van antes de /:grupo para que no se confundan. */
export const constanciasAdmin = (o: OpcionesConstancias) =>
  new Hono()
    .get("/constancias/folio/:folio", v("param", FolioParam), v("query", Orientacion), async (c) =>
      c.json(await documentoAdmin(c.req.valid("param").folio, o, c.req.valid("query").orientacion)),
    )
    .patch("/constancias/disenos/:clave", v("param", Clave), v("json", EdicionDiseno), async (c) => c.json(await editarDiseno(c.req.valid("param").clave, c.req.valid("json"), o)))
    .delete("/constancias/disenos/:clave", v("param", Clave), async (c) => {
      await borrarDiseno(c.req.valid("param").clave, o);
      return c.body(null, 204);
    })
    .put("/constancias/disenos/:clave/usos", v("param", Clave), v("json", Usos), async (c) => c.json(await asignarDiseno(c.req.valid("param").clave, c.req.valid("json").refs, o)))
    .get("/constancias/:grupo", v("param", Grupo), v("query", FiltroEmitidas), async (c) => c.json(await listarEmitidas(c.req.valid("param").grupo, c.req.valid("query"), o)))
    .get("/constancias/:grupo/opciones", v("param", Grupo), async (c) => c.json(await listarOpciones(c.req.valid("param").grupo, o)))
    .get("/constancias/:grupo/disenos", v("param", Grupo), async (c) => c.json(await listarDisenos(c.req.valid("param").grupo, o)))
    .post("/constancias/:grupo/disenos", v("param", Grupo), v("json", AltaDiseno), async (c) => c.json(await crearDiseno(c.req.valid("param").grupo, c.req.valid("json"), o), 201))
    /* Constancia de cada curso o webinar: horizontal (con la que se emite) y vertical opcional (10/12/2026). */
    .get("/constancias/:grupo/de/:ref", v("param", GrupoRef), async (c) => {
      const p = c.req.valid("param");
      return c.json(await constanciaDeRef(p.grupo, p.ref, o));
    })
    .post("/constancias/:grupo/de/:ref/:orientacion", v("param", GrupoRefOrientacion), v("json", AltaDisenoRef), async (c) => {
      const p = c.req.valid("param");
      return c.json(await subirDisenoRef(p.grupo, p.ref, p.orientacion, c.req.valid("json"), o), 201);
    })
    .delete("/constancias/:grupo/de/:ref/vertical", v("param", GrupoRef), async (c) => {
      const p = c.req.valid("param");
      return c.json(await quitarVertical(p.grupo, p.ref, o));
    });
