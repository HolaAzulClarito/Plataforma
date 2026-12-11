# ADR-014: Constancia de cada webinar y curso, en horizontal y vertical

**Estado:** Aceptado
**Fecha:** 10/12/2026
**Decide:** Azul Clarito

## Contexto
Los diseños de constancia se manejaban solo desde Constancias > Diseños: se sube un diseño y se asigna a uno o varios cursos o webinars (ADR-011).

El equipo pidió configurar la constancia desde el propio webinar o curso:
- cargar la plantilla;
- acomodar el nombre: posición, tamaño y color;
- tenerla en horizontal (por defecto) y en vertical.

## Decisión
1. **Botón "Constancia".**
   - En la fila de cada webinar, en lugar de "Datos para el ponente". Esos datos siguen en el editor del webinar.
   - En la fila de cada curso.
   - Los dos abren `/admin/constancias/:grupo/de/:ref`.
2. **Dos versiones por webinar o curso.**
   - **Horizontal (por defecto):**
     - Es la de siempre (`plantilla_constancia`) y con ella se emiten las constancias.
     - Sin plantilla, se usa el diseño por defecto de Kirón.
   - **Vertical (opcional):**
     - Va en `plantilla_constancia_vertical`.
     - El médico la elige al descargar (`?orientacion=vertical`).
     - Se dibuja con la plantilla vertical vigente, no se copia a la constancia, así que al cambiarla cambia también para las ya emitidas.
3. **Cada plantilla es un diseño normal** (`plantillas_constancia`).
   - Aparece en Diseños y su espacio del nombre se edita igual que ahí: posición, ancho, tamaño, grosor y color.
   - El editor es el mismo componente (`EditorCaja`).
   - La API nombra la plantilla con el título y la orientación.
4. **Validación.** La horizontal debe ser más ancha que alta y la vertical más alta que ancha. Se revisa en el navegador, en la API y, para la vertical, en la base (`admin_diseno_vertical`).
5. **Plantilla compartida.** Si la plantilla también la usan otros webinars o cursos (asignada desde Diseños), la página lo avisa: los cambios se ven en todos.

## Consecuencias
- Hay que aplicar `20261226000000_constancia_vertical.sql` en Supabase antes de desplegar la API.
- Al cambiar la plantilla horizontal, las constancias nuevas usan la nueva; las ya emitidas conservan la suya (ADR-011). Las emitidas sin diseño toman la nueva.
- La descarga vertical está en Mis certificados. La landing del webinar y la página del curso siguen descargando la horizontal.
