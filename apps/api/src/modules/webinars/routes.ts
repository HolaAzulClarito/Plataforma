import { Hono } from "hono";
import { usuarioActual } from "../../lib/usuario";
import { v } from "../../lib/http";
import { SlugParam } from "../../lib/schemas";
import { WebinarCreateBody } from "./schemas";
import { adminWebinars, attend, attendees, createWebinar, getWebinar, listWebinars, myWebinar, nextWebinar, register, type OpcionesWebinars } from "./service";


/* "/webinars/proximo" se declara antes de "/webinars/:slug" para conservar el contrato NextWebinar. */
export const webinarsPublic = new Hono()
  .get("/webinars/proximo", async (c) => c.json(await nextWebinar()))
  .get("/webinars", async (c) => c.json(await listWebinars()))
  .get("/webinars/:slug", v("param", SlugParam), async (c) => c.json(await getWebinar(c.req.valid("param").slug)));

/* o.asistenciaSimulada: true con AUTH_MODE=demo; false con sesión real (POST .../asistencia responde 409). */
export const webinarsMe = (o: OpcionesWebinars) =>
  new Hono()
    .get("/webinars/:slug", v("param", SlugParam), async (c) => c.json(await myWebinar(usuarioActual(c), c.req.valid("param").slug, o)))
    .post("/webinars/:slug/registro", v("param", SlugParam), async (c) => c.json(await register(usuarioActual(c), c.req.valid("param").slug, o)))
    .post("/webinars/:slug/asistencia", v("param", SlugParam), async (c) => c.json(await attend(usuarioActual(c), c.req.valid("param").slug, o)));

export const webinarsAdmin = new Hono()
  .get("/webinars", async (c) => c.json(await adminWebinars()))
  .post("/webinars", v("json", WebinarCreateBody), async (c) => c.json(await createWebinar(c.req.valid("json")), 201))
  .get("/webinars/:slug/asistentes", v("param", SlugParam), async (c) => c.json(await attendees(c.req.valid("param").slug)));
