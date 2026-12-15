import { Hono } from "hono";
import { v } from "../../lib/http";
import { BannerAltaBody, BannerEdicionBody, BannerIdParam, BannerOrdenBody } from "./schemas";
import { bannersAdmin, bannersPublicos, borrarBanner, crearBanner, editarBanner, ordenarBanners, type OpcionesBanners } from "./service";

export const bannersPublic = (o: OpcionesBanners) => new Hono().get("/banners", async (c) => c.json(await bannersPublicos(o)));

/* "/banners/orden" se declara antes de "/banners/:id". */
export const bannersAdminRoutes = (o: OpcionesBanners) =>
  new Hono()
    .get("/banners", async (c) => c.json(await bannersAdmin(o)))
    .post("/banners", v("json", BannerAltaBody), async (c) => c.json(await crearBanner(c.req.valid("json"), o), 201))
    .put("/banners/orden", v("json", BannerOrdenBody), async (c) => c.json(await ordenarBanners(c.req.valid("json").ids, o)))
    .patch("/banners/:id", v("param", BannerIdParam), v("json", BannerEdicionBody), async (c) =>
      c.json(await editarBanner(c.req.valid("param").id, c.req.valid("json"), o)),
    )
    .delete("/banners/:id", v("param", BannerIdParam), async (c) => {
      await borrarBanner(c.req.valid("param").id, o);
      return c.body(null, 204);
    });
