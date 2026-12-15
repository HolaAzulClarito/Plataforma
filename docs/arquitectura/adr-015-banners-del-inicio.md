# ADR-015: Banners del inicio a todo lo ancho

**Estado:** Aceptado
**Fecha:** 15/12/2026
**Decide:** Azul Clarito

## Contexto
El inicio abría con un carrusel de tres destacados armado en código: texto, botones y bloques de color. Los cambios de contenido pedían un despliegue y el resultado no convencía al equipo.

El equipo de diseño de Kirón va a mandar banners terminados en WebP, con el texto ya en la imagen. Se pidió que ocupen todo el ancho de la pantalla y que se suban desde el administrador.

## Decisión
1. **Página "Banners" en el administrador** (`/admin/banners`).
   - Alta con:
     - imagen de escritorio (obligatoria);
     - imagen para celular (opcional);
     - texto alternativo;
     - enlace;
     - publicado o no.
   - Se puede editar, publicar u ocultar con un interruptor, cambiar el orden con flechas y borrar con confirmación.
2. **Formato de las imágenes.**
   - WebP, JPG o PNG de hasta 1.5 MB.
   - El tipo se valida por la firma del archivo, igual que los flyers.
   - Se suben tal cual llegan, sin convertirlas.
   - El formulario recomienda 1920 × 640 px (3:1) para escritorio y 1080 × 1350 px (4:5) para celular. Si la proporción es otra, avisa pero no bloquea.
3. **Hasta 8 banners por marca.**
4. **En el inicio**, los banners publicados se muestran:
   - a todo lo ancho, completos y sin recorte (`width: 100%`, `height: auto`);
   - en su orden;
   - con fundido entre uno y otro;
   - con flechas y puntos si hay más de uno.
   - El autoplay sigue las reglas del carrusel anterior: cada 7 s, se pausa con hover, foco o un modal abierto, y se apaga con movimiento reducido.
   - En pantallas de hasta 640 px se usa la versión para celular, si la hay (`<picture>`).
   - La búsqueda y las estadísticas quedan debajo.
5. **Respaldo.** Sin banners publicados, o si la API no responde, el inicio muestra el carrusel de destacados de siempre. Mientras cargan, se reserva el espacio para que la página no brinque.
6. **Enlace.** Se aceptan:
   - una ruta del sitio (`/academia`), que navega dentro de la app;
   - una dirección `https://`, que abre en otra pestaña.
   - Se rechaza cualquier otra cosa: `javascript:`, `//otro.sitio`, `http://`.
7. **Persistencia** (migración `20261230000000_banners.sql`):
   - Tabla `public.banners`: solo `kiron_api` y `service_role`, con RLS. En la tabla van las rutas de las imágenes.
   - Bucket público `banners` en Storage para las imágenes.
   - En demo (ADR-003), en memoria, con la imagen como data URL.
8. **Contrato** en `packages/shared/src/banners.ts`:
   - `GET /api/banners`
   - `GET|POST /api/admin/banners`
   - `PATCH|DELETE /api/admin/banners/:id`
   - `PUT /api/admin/banners/orden`

## Consecuencias
- Cambiar el inicio ya no requiere desarrollo: el equipo sube, ordena y publica.
- El texto del banner vive en la imagen. Por eso el texto alternativo es obligatorio, para lectores de pantalla y buscadores.
- La migración no está aplicada todavía en Supabase de pruebas. Hasta aplicarla, el inicio con sesión real muestra el carrusel de respaldo.
- Pendiente: quitar metadatos (EXIF) de las imágenes al subirlas, igual que con los flyers.
