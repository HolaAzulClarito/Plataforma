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
6. **Eliminar diseños sin emitir.** En Constancias > Diseños se puede eliminar un diseño desde su tarjeta o desde su editor, solo si no tiene constancias emitidas.
   - Se hace con `admin_borrar_diseno_constancia`.
   - Se quita de los webinars y cursos que lo usaban, en horizontal o vertical. La horizontal vuelve al diseño por defecto; sin vertical, el médico baja solo la horizontal.
   - Su imagen se borra de Storage solo si la subió el administrador (`diseno_*`). Los diseños originales de WordPress conservan su archivo.
   - Con constancias emitidas no se puede borrar, porque su diseño se dibuja al abrirlas.

## Consecuencias
- Hay que aplicar `20261226000000_constancia_vertical.sql` y `20261227000000_borrar_diseno_constancia.sql` en Supabase antes de desplegar la API.
- Al cambiar la plantilla horizontal, las ya emitidas también la toman (adenda del 11/12/2026, abajo).
- La descarga vertical está en Mis certificados. La landing del webinar y la página del curso siguen descargando la horizontal.

## Adenda 11/12/2026: cambiar la plantilla corrige también las emitidas
El cliente pidió que, al reemplazar la plantilla horizontal de un webinar o curso, todas sus constancias ya emitidas tomen la nueva: la plantilla se cambia para corregir faltas de ortografía o datos, y las constancias deben salir corregidas.

- **Base:** `20261228000000_reemplazar_plantilla_constancia.sql` crea `admin_reemplazar_plantilla_constancia(p_marca, p_grupo, p_ref, p_clave)`. Deja el diseño asignado al webinar o curso y se lo da a todas sus constancias emitidas, tuvieran o no diseño. Devuelve cuántas cambiaron.
- **Solo ese webinar o curso.** Asignar un diseño desde Constancias > Diseños sigue igual: solo lo toman las emitidas que no tenían diseño.
- **Espacio del nombre:** la plantilla nueva hereda la posición, el ancho, el tamaño, el grosor y el color de la anterior, para que las emitidas no se descuadren. También al cambiar la vertical.
- **Confirmación:** si hay constancias emitidas, el administrador confirma antes de subir la plantilla. Al terminar, ve cuántas se actualizaron.
- **Sin cambios:** folio, titular y fecha. Las URLs de verificación siguen igual.
- La plantilla anterior se queda en Diseños sin emitidas; se puede borrar.
- Esto reemplaza, para la plantilla horizontal de cada webinar o curso, la regla de ADR-011 de que las emitidas conservan su diseño.
- Hay que aplicar la migración en Supabase antes de desplegar la API.
