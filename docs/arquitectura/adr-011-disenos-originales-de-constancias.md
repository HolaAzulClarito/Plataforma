# ADR-011: Diseños originales de las constancias de Kirón

**Estado:** Aceptado
**Fecha:** 10/12/2026
**Decide:** Azul Clarito

## Contexto
Con sesión real, todas las constancias se dibujaban con el diseño por defecto de la plataforma: la hoja verde con "Documento de ejemplo" y un QR de ejemplo. Las plantillas del editor de constancias siguen en memoria (ADR-003), así que no aplicaban a la base.

La exportación de WordPress del 24/11/2026 trae los diseños con que se emitieron:
- **Cursos:** 15 diseños del builder de Tutor (`plantillas_certificado.json` y sus imágenes). Cada uno guarda la caja exacta del nombre: posición, ancho, tamaño, peso y color, en un lienzo de 880 de ancho.
- **Webinars:** 93 fondos (`assets/constancias-webinar/<id>.png`). WordPress armaba el PDF al vuelo con el fondo y el nombre, sin guardar la posición.
- **Cursos antiguos:** usaban diseños clásicos de Tutor Pro (`dhoritry`, `oftalmologia`, `parasitologia`) que viven en el plugin y no se exportaron. Son 630 constancias.

## Decisión
1. **Tabla y bucket.** Los diseños viven en `public.plantillas_constancia` y la imagen en el bucket público `constancias` (migración `20261223000000`).
   - La tabla guarda la marca, la clave, la imagen y la caja del nombre: centro y ancho en % de la imagen, tamaño en unidades de una hoja de 880 de ancho, peso y color.
   - Las claves son `tutor_cb_<id>` para cursos (la misma que ya trae `constancias.plantilla`) y `webinar_<id de WordPress>` para webinars.
   - kiron_api solo lee; los scripts de migración escriben.
2. **Posición del nombre.**
   - **Cursos:** la del builder, relativa a la imagen.
   - **Webinars:** se detecta en cada fondo el espacio en blanco entre el encabezado ("Certificado de asistencia a") y la línea que le sigue. El nombre va centrado ahí, con el ancho de la línea y el color del encabezado. Se revisó a ojo en los 93 fondos.
   - Los resultados están en `scripts/migracion/datos/plantillas-constancia-kiron.json`, que escribe `scripts/migracion/analizar-plantillas.py`.
3. **El diseño se asigna a cada constancia.**
   - Cada webinar de la plataforma guarda el suyo en `public.webinars.plantilla_constancia`, y `emitir_constancias_webinar` lo copia a la constancia al emitirla.
   - Las constancias migradas lo llevan directo.
4. **Lógica del nombre** (`packages/shared/src/constancias.ts`).
   - El nombre sale del perfil, sin grado al inicio.
   - Si se capturó todo en mayúsculas o todo en minúsculas, pasa a formato de nombre propio ("MARÍA DE LA LUZ" → "María de la Luz"). Si ya trae mayúsculas y minúsculas, se respeta.
   - Se achica hasta caber en el ancho de su espacio, hasta la mitad del tamaño del diseño. En WordPress los nombres largos se cortaban.
5. **Documento.**
   - Con diseño original, la hoja toma la proporción de la imagen y solo se dibuja el nombre: el curso, la fecha y los ponentes ya vienen impresos en el diseño.
   - Se imprime a página completa, sin la barra de la plataforma, con el folio y la liga de verificación abajo.
   - Sin diseño cargado, la constancia usa el diseño por defecto.
6. **Verificación.** `/api/constancias/:folio` y la descarga aceptan también el folio de Tutor (hexadecimal, en minúsculas) de las constancias de curso migradas.

## Consecuencias
- Las constancias de WordPress se ven como se emitieron, con el nombre actual del perfil.
- Usan el diseño por defecto mientras no se rehagan sus diseños:
  - las 630 de diseños clásicos de Tutor Pro;
  - las de webinars sin fondo en WordPress;
  - las de webinars nuevos de la plataforma.
- ~~El editor de constancias del administrador sigue en memoria.~~ Resuelto en la adenda del 10/12/2026.

## Adenda (10/12/2026): sección Constancias del administrador
Las constancias tienen su propia sección en el administrador (`/admin/constancias`), separada en **Cursos y diplomados** y **Webinars**. Sustituye la pestaña "Certificados" de Academia, que ahora lleva aquí.

- **Solo diseños.** Las constancias se emiten por las reglas (registro a un webinar concluido, curso aprobado; el registro tardío exige además el 85 % de la grabación, ADR-018). El administrador no las emite ni las revoca a mano.
- **Emitidas.** Lista paginada con titular, correo, curso o webinar, fecha y folio. Busca por nombre, correo o folio (también el de WordPress) y filtra por curso o webinar. Descarga cualquier constancia y abre su verificación. Sin nombre en el perfil no se descarga.
  - Con sesión real, `public.admin_constancias` (security definer: kiron_api no lee `auth.users`).
- **Diseños.** Galería con el diseño real y el nombre de muestra.
  - Alta: la imagen se sube al bucket `constancias` (JPG, PNG o WebP, hasta 1 MB; el navegador la reduce si pesa más).
  - Editor: el espacio del nombre se arrastra o se mueve con el teclado; posición, ancho, tamaño, grosor y color con controles. Vista previa con nombre corto, largo o uno de prueba, y vista previa de impresión.
  - Editar un diseño cambia cómo se ven todas sus constancias, también las emitidas: el diseño se dibuja al abrirlas. Folio, titular y fecha no cambian.
  - Asignación: cada curso o webinar usa un diseño. Asignarlo lo quita del anterior; las constancias ya emitidas de ese curso o webinar que usaban el diseño por defecto toman el nuevo. Las que ya tenían uno lo conservan. `public.admin_asignar_diseno_constancia`.
  - Cursos: `public.academia_cursos.plantilla_constancia`. La emisión de constancias de curso con sesión real llega cuando la academia guarde su avance en la base.
- **Panel del médico.** "Mis certificados" separa cursos y diplomados de webinars, y ya no muestra el origen.
- Migración `20261224000000_admin_constancias.sql`. En demo, todo en memoria (las plantillas con `tipo: "webinar"` son de webinars).
