import { Hono } from "hono";
import { z } from "zod";
import { v } from "../../lib/http";
import { SlugParam } from "../../lib/schemas";
import { CategoryBody, CategoryParam, ProductListQuery, ProductPatchBody, ProductSaveBody, RepsSaveBody } from "./schemas";
import {
  adminGetProduct,
  adminListCategories,
  adminListProducts,
  createCategory,
  createProduct,
  deleteCategory,
  deleteProduct,
  duplicateProduct,
  listCategories,
  listCountries,
  listDistributors,
  listProducts,
  listReps,
  listVideos,
  productDetail,
  saveReps,
  updateProduct,
} from "./service";
import { deleteTechSheet, listMedia, listTechSheets, MEDIA_FOLDERS, uploadMedia, uploadTechSheet } from "./storage";

const MediaQuery = z.object({ carpeta: z.enum(MEDIA_FOLDERS).optional() });
const MediaUploadBody = z.object({
  filename: z.string().trim().min(1).max(160),
  dataUrl: z.string().min(32).max(2_000_000),
  folder: z.enum(MEDIA_FOLDERS).optional(),
});
const TechSheetUploadBody = z.object({
  slug: z.string().trim().min(1).max(80),
  lang: z.enum(["es", "en"]),
  filename: z.string().trim().min(1).max(200),
  dataUrl: z.string().min(32).max(22_000_000),
});
const TechSheetDeleteParam = z.object({
  slug: z.string().trim().min(1).max(80),
  lang: z.enum(["es", "en"]),
});

/* Público. El filtrado y orden de productos se hacen en el cliente, como en el demo. Solo productos publicados (ADR-009). */
export const catalogoPublic = new Hono()
  .get("/categorias", async (c) => c.json(await listCategories()))
  .get("/productos", async (c) => c.json(await listProducts()))
  .get("/productos/:slug", v("param", SlugParam), async (c) => c.json(await productDetail(c.req.valid("param").slug)))
  .get("/productos/:slug/fichas", v("param", SlugParam), async (c) => c.json(await listTechSheets(c.req.valid("param").slug)))
  .get("/representantes", async (c) => c.json(await listReps()))
  .get("/distribuidores", async (c) => c.json(await listDistributors()))
  .get("/paises", async (c) => c.json(await listCountries()))
  .get("/videos", async (c) => c.json(await listVideos()));

/* Administración de productos (rol admin). Se identifican por slug: es la llave del catálogo. Y de representantes: la
   página completa se reemplaza con PUT /representantes. */
export const catalogoAdmin = new Hono()
  .put("/representantes", v("json", RepsSaveBody), async (c) => c.json(await saveReps(c.req.valid("json"))))
  .get("/categorias", async (c) => c.json(await adminListCategories()))
  .post("/categorias", v("json", CategoryBody), async (c) => c.json(await createCategory(c.req.valid("json").nombre), 201))
  .delete("/categorias/:nombre", v("param", CategoryParam), async (c) => c.json(await deleteCategory(c.req.valid("param").nombre)))
  .get("/productos", v("query", ProductListQuery), async (c) => c.json(await adminListProducts(c.req.valid("query"))))
  .get("/productos/:slug", v("param", SlugParam), async (c) => c.json(await adminGetProduct(c.req.valid("param").slug)))
  .post("/productos", v("json", ProductSaveBody), async (c) => c.json(await createProduct(c.req.valid("json")), 201))
  .patch("/productos/:slug", v("param", SlugParam), v("json", ProductPatchBody), async (c) => c.json(await updateProduct(c.req.valid("param").slug, c.req.valid("json"))))
  .post("/productos/:slug/duplicar", v("param", SlugParam), async (c) => c.json(await duplicateProduct(c.req.valid("param").slug), 201))
  .delete("/productos/:slug", v("param", SlugParam), async (c) => {
    await deleteProduct(c.req.valid("param").slug);
    return c.body(null, 204);
  })
  .get("/medios", v("query", MediaQuery), async (c) => c.json(await listMedia(c.req.valid("query").carpeta)))
  .post("/medios", v("json", MediaUploadBody), async (c) => c.json(await uploadMedia(c.req.valid("json")), 201))
  .post("/fichas", v("json", TechSheetUploadBody), async (c) => c.json(await uploadTechSheet(c.req.valid("json")), 201))
  .delete("/fichas/:slug/:lang", v("param", TechSheetDeleteParam), async (c) => {
    const { slug, lang } = c.req.valid("param");
    await deleteTechSheet(slug, lang);
    return c.body(null, 204);
  });
