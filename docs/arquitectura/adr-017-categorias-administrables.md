# ADR-017: Categorías de productos administrables

**Estado:** Aceptado
**Fecha:** 17/12/2026
**Decide:** Azul Clarito
**Depende de:** ADR-009 (productos administrables)

## Contexto
Las categorías venían de la carga inicial y eran de solo lectura. Se pidió crear y borrar categorías, agregarlas a otros productos y quitarle o cambiarle la categoría a un producto.

## Decisión
1. `GET`, `POST` y `DELETE` en `/api/admin/categorias`. Los nombres no se repiten, sin distinguir mayúsculas ni acentos.
2. Borrar una categoría no borra productos. Si era la principal, la primera adicional toma su lugar; si no hay otra, el producto queda sin categoría.
3. Un producto puede no tener categoría: `cat` vacío en la API, `null` en la base. Si solo tiene adicionales, la primera pasa a ser la principal.
4. El catálogo público filtra y cuenta por todas las categorías del producto, no solo por la principal.
5. El sitio no muestra categorías sin productos publicados.

## Consecuencias
- La migración `20261231000600_categorias_admin.sql` se aplica antes de publicar la API que la usa.
- No hay opción de renombrar: se crea la nueva, se asigna y se borra la anterior.
- Una categoría nueva se muestra en español también en la versión en inglés hasta agregar su traducción.
