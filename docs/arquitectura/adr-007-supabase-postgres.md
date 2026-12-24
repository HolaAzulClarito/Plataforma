# ADR-007: Persistencia en Supabase (PostgreSQL) con migración por fases

**Estado:** Aceptado (02/12/2026)
**Fecha:** 01/12/2026
**Decide:** Tech lead Azul Clarito

> **Decisiones confirmadas el 02/12/2026**
> - ORM: Drizzle (`drizzle-orm` + driver `postgres`). Las migraciones SQL de `supabase/migrations` siguen siendo la fuente
>   de verdad; `apps/api/src/db/schema.ts` es un espejo tipado y una prueba detecta diferencias. Sin `drizzle-kit`.
> - La API se conecta con el rol propio `kiron_api` (menor privilegio), no con `postgres`
>   (`20261202000300_rol_kiron_api.sql`). Cada fase agrega sus permisos en una migración nueva.
> - Con `DATABASE_URL` configurada, una falla de la base responde 503: no hay respaldo a los JSON.
> - Entornos (04/12/2026): Vercel quedó retirado (web y API). Render es solo un entorno provisional de pruebas (API y web). La producción
>   definitiva será el servidor propio de Grupo Garvo (`docs/despliegue-render.md`, sección 4).
>   **Corrección (07/12/2026):** la web de pruebas volvió a Vercel y reenvía `/api/*` a la API de Render (`vercel.json`). La API sigue en Render.
> - Fase 1 terminada (02/12/2026): el catálogo se lee de Postgres cuando hay `DATABASE_URL`.
> - Sin tablas de puntos: el Club MVZ no se activa en esta fase (queda en el demo en memoria). Superado: desde ADR-012 los puntos se guardan en `academia_registros`.

## Contexto
ADR-003 dejó la API con datos semilla en memoria. Con la API en Render, cada redespliegue o reinicio por inactividad
borra lo que se capture en el administrador, y no es posible probar flujos de varios días (inscripciones, intentos,
constancias). El equipo eligió Supabase como proveedor de base de datos.

## Opciones consideradas
| Opción | A favor | En contra | Costo aproximado |
|---|---|---|---|
| Supabase (Postgres gestionado) | Postgres estándar, pooler incluido, Auth disponible para la fase 4, panel para el equipo | Plan gratuito pausa proyectos inactivos | [FALTA DATO: precio vigente en MXN del plan Free/Pro] |
| Postgres en Render | Mismo proveedor que la API | Sin Auth ni panel de datos; la instancia gratuita expira | [FALTA DATO] |
| Seguir en memoria | $0 MXN | No sirve para pruebas reales | $0 MXN |

## Decisión propuesta
1. **Base de datos:** Supabase, región `us-east-1` (N. Virginia), junto a la API en Render (`virginia`).
2. **Acceso:** la API se conecta directo a Postgres con `DATABASE_URL` (pooler de Supabase en modo transacción, puerto
   6543). El frontend **no** habla con Supabase: todo pasa por la API, que conserva el contrato de `@kiron/shared`.
3. **RLS activo y sin políticas** en todas las tablas: la llave `anon` de Supabase no puede leer ni escribir nada.
4. **Migraciones SQL versionadas** en `supabase/migrations/`, aplicadas con la CLI de Supabase. ORM: Drizzle (ya previsto
   en ADR-003), con `prepare: false` en el driver por el pooler en modo transacción.
5. **Coexistencia:** sin `DATABASE_URL`, la API sigue en memoria (desarrollo local y pruebas no cambian). Cada módulo
   pasa a Postgres cuando su fase está lista; las rutas y el frontend no se tocan.

## Fases
| Fase | Alcance | Estado |
|---|---|---|
| 1 | Catálogo y red comercial (categorías, productos, países, representantes, videos). Solo lectura | Terminada (02/12/2026). Después se volvió editable: productos (ADR-009), categorías (ADR-017) y representantes |
| 2 | Academia: cursos, editor, inscripciones, avance, intentos, solicitudes, ajustes | Terminada: registros en jsonb con la memoria como área de trabajo (ADR-012) |
| 3 | Webinars, Club MVZ (puntos, canjes), plantillas y constancias | Terminada: webinars (`20261209000000`), constancias (ADR-011 y ADR-014), Club MVZ en `academia_registros` (ADR-012) y banners (ADR-015) |
| 4 | Auth real (Supabase Auth) en lugar del rol de demo, aviso de privacidad LFPDPPP, datos de médicos reales | Auth real en uso en pruebas (`AUTH_MODE=supabase`, ADR-003) con las cuentas migradas de WordPress (ADR-008). Pendiente: revisión del aviso de privacidad [FALTA DATO] |

## Consecuencias
- ~~`env.ts` ya valida `DATABASE_URL` (opcional). Todavía no se lee en ningún servicio.~~ Hoy la leen todos los módulos con base de datos.
- `supabase/seed.sql` se genera de `apps/api/src/data/real/*.json`: el JSON sigue siendo la fuente de verdad del catálogo
  hasta que el administrador lo edite en la base de datos.
- Los datos de ejemplo (alumnos, puntos, KPIs) **no** se cargan en Supabase de producción; solo en un proyecto de pruebas.
- Las credenciales de Supabase (contraseña de BD, `service_role`) viven solo en el entorno donde corre la API (hoy Render de
  pruebas; en producción, el servidor de Grupo Garvo) y en el `.env` local, nunca en el repo.

## Cuándo revisar esta decisión
Al cerrar la fase 1 (medir latencia Render-Supabase), antes de la fase 4 (auth y datos personales) y al definir la ubicación
del servidor de Grupo Garvo: la región de Supabase (`us-east-1`) se eligió por cercanía a Render.

## Actualización 24/12/2026
- **RLS.** Sigue activo en todas las tablas y la llave `anon` no lee ni escribe nada. Ya no está "sin políticas": cada migración le da a `kiron_api` políticas explícitas por operación, solo donde la API escribe. `apps/api/tests/db-esquema.test.ts` fija la lista completa.
- **Funciones `security definer`.** Para lo que `kiron_api` no puede leer directo (por ejemplo `auth.users`) hay funciones con permisos acotados: `admin_personas`, `admin_constancias`, `admin_webinar_registrados`, `emitir_constancias_webinar` y `emitir_constancia_curso`.
- **Cómo se aplican las migraciones.** Con la CLI (`npx supabase db push`, `docs/despliegue-render.md`) o con un script que ejecuta cada archivo en una transacción con `DATABASE_URL`. Las migraciones se escriben idempotentes. Antes de publicar una API que usa una migración nueva, la migración se aplica en la base de pruebas. Hay 46 migraciones al 24/12/2026.
- **Varias instancias.** La academia supone una sola instancia de la API (ADR-012).
