# ADR-003: Etapa 1 con datos semilla en memoria y login simulado

**Estado:** Aceptado. Superado en parte por ADR-007 y ADR-012 (ver actualización del 24/12/2026)
**Fecha:** 26/11/2026
**Decide:** Tech lead Azul Clarito (aprobado en conversación, Gate 2)

## Contexto
El objetivo de esta etapa es organizar el proyecto y migrarlo a React con paridad funcional. Todavía no hay hosting de base de datos, proveedor de login ni presupuesto aprobado para infraestructura.

## Opciones consideradas
| Opción | A favor | En contra | Costo aproximado |
|---|---|---|---|
| Datos semilla JSON en memoria | Cero infraestructura; paridad rápida con el demo | Los cambios se pierden al reiniciar la API | $0 MXN |
| PostgreSQL + Drizzle + auth gestionado | Persistencia real | Requiere hosting, costos y alta de proveedor | [FALTA DATO] |

## Decisión
La API carga los JSON de `apps/api/src/data/` al arrancar y guarda los cambios en memoria. El login es simulado: el cliente elige el rol `mvz` o `admin` y la API lo recibe en un encabezado de demo. **No es un mecanismo de seguridad** y no debe llegar a producción.

## Consecuencias
- Los servicios exponen funciones con firmas que no dependen del almacenamiento, para cambiar a Drizzle sin tocar rutas ni frontend.
- Los datos reales (catálogo, cursos, representantes) y los de ejemplo (alumnos, puntos, KPIs) viven en carpetas separadas.
- Los datos personales de ejemplo son ficticios; los reales de representantes ya son públicos en kironmexico.com.

## Cuándo revisar esta decisión
Antes de cualquier uso con médicos reales: se requiere PostgreSQL, un proveedor de auth gestionado y un aviso de privacidad conforme a la LFPDPPP.

## Actualización 24/12/2026
La API tiene dos modos (`AUTH_MODE` en `apps/api/src/env.ts`):
- **`demo`:** lo que describe este ADR. Datos semilla en memoria y rol simulado. Se usa en desarrollo local y en las pruebas.
- **`supabase`:** sesión real con Supabase Auth, en cookies `httpOnly`, `SameSite=Lax` y, fuera de desarrollo, `Secure` con prefijo `__Host-` (`apps/api/src/lib/session.ts`). Los datos viven en Supabase (ADR-007 y ADR-012). Es el modo de Render de pruebas.

La API no arranca con `AUTH_MODE=demo` y `NODE_ENV=production`, así que el rol simulado no puede llegar a producción.

Sigue pendiente de este ADR: confirmar que el aviso de privacidad publicado cumple la LFPDPPP con los datos que hoy se guardan, entre ellos el avance de las grabaciones (ADR-018). [FALTA DATO]
