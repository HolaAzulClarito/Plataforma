# ADR-015: Banners del inicio a todo lo ancho

**Estado:** Aceptado
**Fecha:** 15/12/2026
**Decide:** Azul Clarito

## Contexto
El inicio abría con un carrusel de tres destacados armado en código: texto, botones y bloques de color. Los cambios de contenido pedían un despliegue y el resultado no convencía al equipo.

El equipo de diseño de Kirón manda banners terminados en WebP, con el texto ya en la imagen, y no siempre del mismo tamaño. En la plataforma anterior los banners se elegían entre lo ya subido para webinars y cursos. Se pidió:
- que ocupen todo el ancho de la pantalla;
- que se armen desde el administrador;
- reutilizar imágenes;
- poder acomodarlas.

## Decisión
1. **Página "Banners" en el administrador** (`/admin/banners`), con dos pestañas:
   - **Banners:** los que abren el inicio. Se publican u ocultan con un interruptor, se ordenan con flechas, se editan y se borran con confirmación. Hasta 12.
   - **Biblioteca:** imágenes reutilizables, como en la plataforma anterior.
     - Junta los flyers de los webinars, las portadas de los cursos y las imágenes subidas para banners.
     - Se suben imágenes nuevas: WebP, JPG o PNG de hasta 1.5 MB. Se suben tal cual, y el tipo se valida por la firma del archivo.
     - Se borran solo las subidas que ningún banner usa (409 si alguno la usa). Los flyers y las portadas se administran en su propia sección.
2. **El banner apunta a la biblioteca.**
   - Guarda una referencia (`subida:<id>`, `webinar:<slug>` o `curso:<slug>`), no la URL. La URL se resuelve al responder.
   - Si cambia el flyer, cambia el banner. Si el origen desaparece, el banner deja de mostrarse en el inicio y el administrador lo marca.
   - Borrar un banner no borra su imagen.
3. **Dos versiones por banner**, como las manda diseño:
   - **Web:** 1920 × 800 (12:5). Hasta el 15/12/2026 fue 1920 × 640 (3:1); se subió la altura para que el flyer muestre más información.
   - **Móvil:** 1080 × 1350 (4:5). Se usa en pantallas de hasta 640 px. Es opcional: sin ella, el celular muestra la versión web con su encuadre.
   - En el editor cada versión tiene su pestaña, con su imagen y su encuadre.
   - Al elegir la versión móvil, la biblioteca muestra primero las imágenes verticales.
   - La lista muestra las dos miniaturas.
4. **Encuadre por versión.** Como las imágenes llegan de distintos tamaños, cada versión guarda cómo acomodarla:
   - **Rellenar:** cubre todo el banner y recorta lo que sobra.
   - **Completa:** se ve toda la imagen y el espacio libre toma un color de fondo.
   - Zoom (100 a 300 %) y posición: se arrastra la vista previa o se usan los controles.
   - El lienzo y la vista previa del editor usan el mismo cálculo que el inicio (`estiloEncuadre` y `varsEncuadre` en `packages/shared`).
   - En el inicio hay una sola `<img>` dentro de `<picture>`: el encuadre de cada versión va en variables CSS y la hoja de estilos toma el móvil en celular.
4b. **Editor a pantalla completa** (15/12/2026, `BannerEditor.tsx`). Reemplaza al modal: `/admin/banners/nuevo` y `/admin/banners/editar/:id`.
   - A la izquierda, los demás banners para pasar de uno a otro y crear uno nuevo; al centro, el lienzo con la proporción real; a la derecha, los ajustes.
   - En el lienzo se arrastra la imagen, la rueda acerca o aleja y las flechas del teclado la mueven. Las guías marcan los tercios y dónde caen las flechas y los puntos del carrusel.
   - Atajos de posición (esquinas y centro), colores de fondo de la marca y aviso de qué se recorta según la medida de la imagen.
   - Vista previa con una maqueta del inicio (encabezado, carrusel y buscador) en escritorio y en celular.
   - Con cambios sin guardar, salir o cambiar de banner pide confirmación; Ctrl+S guarda.
5. **En el inicio**, los banners publicados se muestran:
   - a todo lo ancho, en su orden;
   - con fundido entre uno y otro;
   - con flechas y puntos si hay más de uno.
   - El autoplay sigue las reglas del carrusel anterior: cada 7 s, se pausa con hover, foco o un modal abierto, y se apaga con movimiento reducido.
   - Abre el inicio: se quitaron el carrusel de destacados y la franja de estadísticas. La búsqueda con sus cuatro píldoras se quitó y volvió el 15/12/2026, debajo del carrusel; sin banners publicados, el inicio abre con ella.
6. **Sin banners.** Si no hay banners publicados, o si la API no responde, el inicio se muestra sin cabecera. Mientras cargan, se reserva el espacio.
7. **Enlace.** Se acepta una ruta del sitio (`/academia`) o una dirección `https://`, que abre en otra pestaña. Se rechaza cualquier otra cosa.
8. **Persistencia** (migración `20261230000000_banners.sql`):
   - Tablas `public.banner_imagenes` y `public.banners`: solo `kiron_api` y `service_role`, con RLS.
   - Bucket público `banners` en Storage.
   - En demo (ADR-003), en memoria, con data URL.
9. **Contrato** en `packages/shared/src/banners.ts`.

## Consecuencias
- Cambiar el inicio ya no requiere desarrollo: el equipo reutiliza o sube, acomoda, ordena y publica.
- El texto del banner vive en la imagen. Por eso el texto alternativo es obligatorio, para lectores de pantalla y buscadores.
- ~~La migración no está aplicada todavía en Supabase de pruebas. Hasta aplicarla, el inicio con sesión real se muestra sin cabecera.~~ Aplicada en la base de pruebas.
- Pendiente: quitar metadatos (EXIF) de las imágenes al subirlas, igual que con los flyers.

## Adenda 21/12/2026: caducidad (K-25)
- Cada banner tiene una fecha de vencimiento (`banners.vence`, migración `20261231000900_banners_vence.sql`): el primer día, en hora de México, en que ya no sale en el inicio.
- Al crearlo, la API la calcula: si es de un webinar, el día siguiente al webinar; si no, a los 6 meses. Sin fecha, no vence.
- El banner vencido se queda en el administrador, marcado como vencido, y deja de mostrarse en el sitio.
- A los banners que ya existían se les aplicó la misma regla al correr la migración.
