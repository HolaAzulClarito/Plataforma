import { Hono } from "hono";
import { usuarioActual } from "../../lib/usuario";
import { v } from "../../lib/http";
import { SlugParam } from "../../lib/schemas";
import { PublicadoBody, VistaBody, WebinarCreateBody } from "./schemas";
import {
  adminWebinars,
  attend,
  attendees,
  createWebinar,
  deleteWebinar,
  getWebinar,
  grabaciones,
  listWebinars,
  myWebinar,
  nextWebinar,
  recordStreamAccess,
  recordView,
  register,
  registrados,
  registradosDatos,
  setPublicado,
  updateWebinar,
  type OpcionesWebinars,
} from "./service";

/* "/webinars/proximo" se declara antes de "/webinars/:slug" para conservar el contrato NextWebinar. */
export const webinarsPublic = (o: OpcionesWebinars) =>
  new Hono()
    .get("/webinars/proximo", async (c) => c.json(await nextWebinar(o)))
    .get("/webinars", async (c) => c.json(await listWebinars(o)))
    .get("/webinars/:slug", v("param", SlugParam), async (c) => c.json(await getWebinar(o, c.req.valid("param").slug)));

/* o.asistenciaSimulada: true con AUTH_MODE=demo; false con sesión real (POST .../asistencia responde 409). */
export const webinarsMe = (o: OpcionesWebinars) =>
  new Hono()
    .get("/grabaciones", async (c) => c.json(await grabaciones(o)))
    .get("/webinars/:slug", v("param", SlugParam), async (c) => c.json(await myWebinar(usuarioActual(c), c.req.valid("param").slug, o)))
    .post("/webinars/:slug/registro", v("param", SlugParam), async (c) => c.json(await register(usuarioActual(c), c.req.valid("param").slug, o)))
    .post("/webinars/:slug/vista", v("param", SlugParam), v("json", VistaBody), async (c) =>
      c.json(await recordView(usuarioActual(c), c.req.valid("param").slug, c.req.valid("json"), o)),
    )
    .post("/webinars/:slug/transmision", v("param", SlugParam), async (c) => c.json(await recordStreamAccess(usuarioActual(c), c.req.valid("param").slug, o)))
    .post("/webinars/:slug/asistencia", v("param", SlugParam), async (c) => c.json(await attend(usuarioActual(c), c.req.valid("param").slug, o)));

export const webinarsAdmin = (o: OpcionesWebinars) =>
  new Hono()
    /* Las grabaciones las ve cualquiera con sesión iniciada, también el admin (09/12/2026). */
    .get("/grabaciones", async (c) => c.json(await grabaciones(o)))
    .get("/webinars", async (c) => c.json(await adminWebinars(o)))
    .post("/webinars", v("json", WebinarCreateBody), async (c) => c.json(await createWebinar(c.req.valid("json"), o), 201))
    .put("/webinars/:slug", v("param", SlugParam), v("json", WebinarCreateBody), async (c) =>
      c.json(await updateWebinar(c.req.valid("param").slug, c.req.valid("json"), o)),
    )
    .patch("/webinars/:slug/publicado", v("param", SlugParam), v("json", PublicadoBody), async (c) =>
      c.json(await setPublicado(c.req.valid("param").slug, c.req.valid("json").publicado, o)),
    )
    .delete("/webinars/:slug", v("param", SlugParam), async (c) => {
      await deleteWebinar(c.req.valid("param").slug, o);
      return c.body(null, 204);
    })
    .get("/webinars/:slug/registrados", v("param", SlugParam), async (c) => c.json(await registrados(c.req.valid("param").slug, o)))
    .get("/webinars/:slug/registrados/datos", v("param", SlugParam), async (c) => c.json(await registradosDatos(c.req.valid("param").slug, o)))
    .get("/webinars/:slug/asistentes", v("param", SlugParam), async (c) => c.json(await attendees(c.req.valid("param").slug, o)));
