# ADR-009: Productos administrables desde el panel

**Estado:** Propuesto (04/12/2026)
**Fecha:** 04/12/2026
**Decide:** Tech lead Azul Clarito. Pendiente de validar con Kirón (Marketing) el flujo de publicación.
**Depende de:** ADR-003 (store en memoria), ADR-007 (Supabase) y el rol `kiron_api` de `20261202000300_rol_kiron_api.sql`.

## Contexto
El catálogo (112 productos reales de kironmexico.com) era de solo lectura: se cargaba de `productos.json` o de la tabla
`public.productos`, y `kiron_api` solo tenía `SELECT`. Marketing necesita mantener el catálogo desde el administrador,
como en un e-commerce: alta, edición, duplicado, borrado, fotos, borradores y fecha de publicación.

## Decisión
1. **Modelo compatible.** `Product` gana campos opcionales: `shortDesc`, `images` (galería sin la principal), `categories`
   (adicionales; `cat` sigue siendo la principal), `inventoryStatus`, `stock`, `sku`, `status` y `publishedAt`. Los
   productos existentes no cambian: sin valor equivale a publicado, en existencia y sin galería.
2. **Forma compacta única.** `compactProduct()` (`packages/shared/src/productos.ts`) quita los valores por defecto. La
   guardan el store y Postgres, así ambas fuentes siguen devolviendo exactamente lo mismo (`tests/catalogo-db.test.ts`).
   El administrador recibe la forma expandida (`expandProduct()`).
3. **Visibilidad pública.** `GET /api/productos` y `GET /api/productos/:slug` solo muestran productos que cumplen
   `isPublic()`: no son borrador y su `publishedAt` ya pasó (o no tiene). Un borrador o programado responde 404 en el sitio.
   Publicar sin fecha toma la hora del servidor solo al pasar de borrador a publicado.
4. **Llave = slug.** Las rutas `/api/admin/productos/:slug` usan el slug porque es la llave primaria. Cambiar el slug
   actualiza los `related` que lo citaban; borrar un producto lo quita de ellos.
5. **Escritura en Postgres.** `20261204000100_productos_admin.sql` agrega las columnas (con default o nulas, sin tocar
   `seed.sql`) y da a `kiron_api` `INSERT`, `UPDATE` y `DELETE` **solo** sobre `public.productos`, con una política RLS
   explícita por operación. Sin `TRUNCATE`. El resto del catálogo sigue de solo lectura.
6. **Imágenes como data URL.** Mismo patrón que flyers y constancias: JPG, PNG o WebP de hasta 1 MB cada una, máximo 8
   fotos y 3.5 MB de data URLs por guardado (cabe en el límite de 5 MB del cuerpo). También se aceptan URLs `https://`.

## Consecuencias
- La ficha pública pierde la pestaña "Videos" y muestra galería, descripción corta y descripción completa. La
  descripción es texto sin HTML: `## Título` abre una sección.
- El acceso al administrador sigue siendo el login simulado (ADR-003): **no apto para producción** hasta la auth real.
- Guardar fotos en base64 dentro de la fila es aceptable para el prototipo, pero engorda la tabla y cada lectura del
  catálogo. Pendiente: mover las fotos a Supabase Storage y guardar solo la URL.
- [FALTA DATO] Si Kirón quiere mostrar inventario o SKU en el sitio público; hoy solo se ven en el administrador.

## Actualización 24/12/2026
- **Fotos.** Ya existe una biblioteca de medios en Supabase Storage (bucket público `productos`, carpetas `kiron` y `petspharma`; `apps/api/src/modules/catalogo/storage.ts`), con la misma vía para las fichas técnicas. Una foto elegida de ahí se guarda como URL `https://`. Las subidas directas se siguen aceptando como data URL, así que el pendiente de dejar de guardar base64 en la fila sigue abierto para esas.
- **Categorías:** administrables desde ADR-017.
- **Acceso:** con `AUTH_MODE=supabase` el administrador entra con sesión real (ADR-003).
- El estado sigue como "Propuesto": falta validar con Marketing de Kirón el flujo de publicación. [FALTA DATO]
