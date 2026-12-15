import { Hono } from "hono";
import { v } from "../../lib/http";
import { BannerEdicionBody, BannerGuardarBody, BannerIdParam, BannerImagenAltaBody, BannerOrdenBody } from "./schemas";
import {
  bannersAdmin,
  bannersPublicos,
  biblioteca,
  borrarBanner,
  borrarImagen,
  crearBanner,
  editarBanner,
  ordenarBanners,
  subirImagen,
  type OpcionesBanners,
} from "./service";

export const bannersPublic = (o: OpcionesBanners) => new Hono().get("/banners", async (c) => c.json(await bannersPublicos(o)));

/* "/banners/orden" y "/banners/biblioteca" se declaran antes de "/banners/:id". */
export const bannersAdminRoutes = (o: OpcionesBanners) =>
  new Hono()
    .get("/banners", async (c) => c.json(await bannersAdmin(o)))
    .post("/banners", v("json", BannerGuardarBody), async (c) => c.json(await crearBanner(c.req.valid("json"), o), 201))
    .put("/banners/orden", v("json", BannerOrdenBody), async (c) => c.json(await ordenarBanners(c.req.valid("json").ids, o)))
    .get("/banners/biblioteca", async (c) => c.json(await biblioteca(o)))
    .post("/banners/biblioteca", v("json", BannerImagenAltaBody), async (c) => c.json(await subirImagen(c.req.valid("json"), o), 201))
    .delete("/banners/biblioteca/:id", v("param", BannerIdParam), async (c) => {
      await borrarImagen(c.req.valid("param").id, o);
      return c.body(null, 204);
    })
    .patch("/banners/:id", v("param", BannerIdParam), v("json", BannerEdicionBody), async (c) =>
      c.json(await editarBanner(c.req.valid("param").id, c.req.valid("json"), o)),
    )
    .delete("/banners/:id", v("param", BannerIdParam), async (c) => {
      await borrarBanner(c.req.valid("param").id, o);
      return c.body(null, 204);
    });
