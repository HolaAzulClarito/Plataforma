import { Hono } from "hono";
import { z } from "zod";
import { FOLIO_RE } from "@kiron/shared";
import { usuarioActual } from "../../lib/usuario";
import { v } from "../../lib/http";
import { myCertificateDocument, myCertificates, verifyFolio, type OpcionesConstancias } from "./service";

/* Acepta minúsculas y espacios alrededor, como el formulario de verificación del demo. */
const FolioParam = z.object({ folio: z.string().max(40).transform((s) => s.trim().toUpperCase()).pipe(z.string().regex(FOLIO_RE)) });

export const constanciasPublic = (o: OpcionesConstancias) =>
  new Hono().get("/constancias/:folio", v("param", FolioParam), async (c) => c.json(await verifyFolio(c.req.valid("param").folio, o)));

export const constanciasMe = (o: OpcionesConstancias) =>
  new Hono()
    .get("/constancias", async (c) => c.json(await myCertificates(usuarioActual(c), o)))
    .get("/constancias/:folio", v("param", FolioParam), async (c) => c.json(await myCertificateDocument(usuarioActual(c), c.req.valid("param").folio, o)));
