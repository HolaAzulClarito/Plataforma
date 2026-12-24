# ADR-008: Integrar la migración de WordPress (H-040, H-041, H-042) en la plataforma Vite + Hono

**Estado:** Aceptado, opción A (02/12/2026)
**Fecha:** 01/12/2026
**Decide:** Tech lead Azul Clarito
**Depende de:** ADR-007 (Supabase, aceptado). Toca ADR-001, ADR-003 y la fase 4 de ADR-007.

> **Decisiones confirmadas el 02/12/2026**
> - Las funciones `legado_hashes_por_email` y `legado_marcar_migrado` viven en el esquema `legado`, no en `public`.
> - `public.perfiles`: un perfil por cuenta y marca. Roles solo `mvz` y `admin`; los migrados entran como `mvz` y los
>   `admin` se crean a mano. Los roles de WordPress quedan solo como referencia.
> - Nivel académico normalizado (`medico_veterinario`, `estudiante`, `otro`, `sin_dato`) con el texto original en
>   `ocupacion_original`. La lista de variantes es provisional hasta confirmar la columna de la exportación.
> - Cédula opcional; solo dígitos, hasta 8.
> - `intentos_login` guarda el HMAC-SHA256 del correo con un secreto del servidor (Etapa 2); bloqueo tras varios intentos
>   fallidos (número y ventana por definir en la Etapa 2).
> - H-024 (04/12/2026): borrar una cuenta o un perfil borra los datos personales, pero nunca las constancias. Los perfiles
>   se borran en cascada; los datos de `legado` se anonimizan y la constancia conserva folio, curso, fecha y verificación,
>   con el titular anonimizado (`20261204000000_h024_anonimizacion.sql`); la verificación muestra "Titular anonimizado".
>   Los exámenes conservan solo puntajes y resultado. `legado.anonimizaciones` impide que una nueva carga reviva esos datos:
>   un trigger de carga omite la contraseña y vacía los datos personales de esas personas, sea cual sea el importador. En la fase 3, `public.constancias.cuenta_id` referencia
>   `auth.users` con `on delete set null`, nunca `cascade`.
> - Por ahora solo Kirón. Dominios de Pet's Pharma y Vets Pharma: `null`.
> - Entornos (04/12/2026): Vercel quedó retirado (web y API). Render es solo un entorno provisional de pruebas (API y web). La producción
>   definitiva será el servidor propio de Grupo Garvo (`docs/despliegue-render.md`, sección 4).
>   **Corrección (07/12/2026):** la web de pruebas volvió a Vercel con el rewrite de `/api/*` a Render del punto 6.
>   Los puntos 5 y 6 de la decisión ya no usan Vercel: las redirecciones 301 y el mismo origen para web y API (cookies de
>   sesión) se configuran en el servidor de Grupo Garvo. [FALTA DATO] servidor web y formato de esa configuración.

## Contexto
El 24/11/2026 se entregó el paquete `Kiron_Migracion_WordPress_v1_24-11-2026` (esquema `legado`, importador, alta de cuentas,
contraseñas de WordPress, constancias con folio de Tutor y redirecciones). Se escribió para `petspharma-plataforma`, que es Next.js:

| Pieza del paquete | Supone | En esta plataforma |
|---|---|---|
| `src/proxy.ts` con `NextResponse.redirect` | Middleware de Next en el borde | No existe. La web es estática en Vercel; Hono solo atiende `/api/*` en Render |
| `import "server-only"` | Separación servidor/cliente de Next | Todo `apps/api` es servidor; el riesgo es que `apps/web` o `packages/shared` importen código con secretos |
| `/<idioma>/verificar/<folio>` | Rutas con prefijo de idioma | Sin prefijo: el idioma vive en la sesión (ADR-004). Ruta: `/verificar/:folio` |
| `signInWithPassword` con `@supabase/ssr` | Supabase Auth con cookies del mismo dominio | Login simulado con `X-Demo-Role` (ADR-003). Auth real es la fase 4 de ADR-007, sin decidir |
| `NEXT_PUBLIC_SUPABASE_URL` | Convención de Next | La API valida sus variables con Zod en `env.ts` |
| `public.marcas` "ya aplicada" | Tabla de marcas existente | No existe en `supabase/migrations` |
| Folio `KI-AAAA-NNNNNN` **o** `cert_hash` de 16 hex | `/verificar/[folio]` acepta los dos | `FOLIO_RE = /^KI-\d{4}-\d{6}$/`: la API responde 400 a un `cert_hash` y la web lo pasa a mayúsculas |

Además, ADR-001 dice que se revise la decisión de Vite "si la plataforma se convierte en el sitio público de kironmexico.com".
Las 465 redirecciones de H-042 son justo ese caso.

## Opciones consideradas
| Opción | A favor | En contra | Costo aproximado |
|---|---|---|---|
| A. Portar el paquete a Hono + Vercel en esta plataforma | Un solo producto; la lógica del paquete casi no depende de Next (SQL, scripts y validación de contraseñas se reutilizan); respeta ADR-001, 002 y 007 | Obliga a adelantar decisiones de la fase 4 (sesión real); las 301 se resuelven en la configuración de Vercel, no en código | [FALTA DATO] horas de port; infraestructura igual a ADR-007 |
| B. Producción en `petspharma-plataforma` (Next) y esta plataforma solo como prototipo | El paquete entra sin cambios | Dos bases de código del mismo producto; se pierde el trabajo de paridad y las reglas del LMS ya probadas aquí | [FALTA DATO] |
| C. Migrar esta plataforma a Next.js ahora | Cumple el disparador de ADR-001 (SEO por página); el paquete entra casi directo | Reescribir el enrutamiento y el despliegue antes de tener base de datos; frena las fases 1 a 3 | Alto, [FALTA DATO] |

## Decisión propuesta
Opción A. El paquete se integra por piezas, cada una con su lugar en el monorepo:

1. **Base de datos.** El esquema `legado` se aplica casi sin cambios en `supabase/migrations`. Antes va una migración nueva con
   `public.marcas`. El archivo cambia de fecha para quedar después de `20261201000000_catalogo.sql`.
2. **Scripts.** `importar-legado.mjs`, `crear-cuentas.mjs`, `generar-muestra-ficticia.mjs` y `generar-redirecciones.mjs` viven
   en `scripts/migracion/`, en la raíz del monorepo (junto a `supabase-seed.mjs`), con los ajustes del plan.
3. **API (Hono).** Todo lo que lleva `server-only` pasa a `apps/api/src/modules/migracion/` y `modules/auth/`. La API sigue siendo el
   único cliente de Supabase (ADR-007, punto 2): el frontend nunca recibe la llave `service_role` ni habla con Supabase Auth.
4. **Verificación de folios.** El contrato `GET /api/constancias/:folio` acepta dos formatos: `KI-AAAA-NNNNNN` (nuevo, en mayúsculas)
   y el `cert_hash` de Tutor (16 hex, en minúsculas). `@kiron/shared` expone `normalizeFolio()` para que web y API normalicen igual.
5. **Redirecciones 301.** Se publican como `redirects` en `vercel.json`, generados desde `legado.redirecciones`. La regla de
   `/certificado-de-tutor/?cert_hash=` se escribe con `has` de tipo query. `LegacyRedirects` agrega la misma regla como respaldo en el cliente.
6. **Sesión real (adelanto acotado de la fase 4).** `POST /api/auth/sesion` hace `signInWithPassword` en el servidor y, si las
   credenciales no son válidas, intenta `migrarPasswordLegado`. Recomendación para el transporte de la sesión: un rewrite de Vercel
   de `/api/*` a Render, para que la API y la web compartan origen y la sesión viaje en cookies `httpOnly`, `Secure` y
   `SameSite=Lax`. Hoy la web llama a `onrender.com` desde `vercel.app`: una cookie entre esos dominios es de terceros y Safari la bloquea.
7. **Coexistencia.** Sin `SUPABASE_URL` la API sigue con el login simulado (igual que `DATABASE_URL` en ADR-007). `X-Demo-Role`
   se acepta solo cuando `AUTH_MODE=demo`.
8. **Marcado del perfil.** `perfil_completo` y el rol se guardan en `app_metadata` o en `public.perfiles`, no en `user_metadata`.
   El usuario puede editar `user_metadata` con su propio token.

## Consecuencias
- Cambia el contrato de `@kiron/shared`: `FOLIO_RE` se separa en `FOLIO_KI_RE` y `FOLIO_TUTOR_RE`; `CertificateVerification` puede
  traer `origen: "migrada"` (el tipo `CertificateOrigin` ya lo contempla).
- Hay que corregir `nextFolio()` en `constancias/service.ts`: hoy calcula el consecutivo con los últimos 6 caracteres de **todos**
  los folios. Con folios hex migrados, `Number("123456")` sube el contador. Debe considerar solo los `KI-`.
- La API suma `bcryptjs`, `@supabase/supabase-js` y `postgres`; los scripts, `csv-parse`.
- `env.ts` suma `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y `AUTH_MODE`, opcionales mientras dure la coexistencia.
- Las 29 pruebas del paquete se portan: 20 de contraseñas tal cual; las de inicio de sesión y redirecciones se reescriben.
- El dominio kironmexico.com tendrá que apuntar al servidor de Grupo Garvo el día del corte. Hoy está en cPanel con WordPress.
- Se dispara la revisión de ADR-001 (SEO). Este ADR no la resuelve: los módulos portados quedan en la API y sobrevivirían a una
  migración futura del frontend a Next.

## Cuándo revisar esta decisión
- Si se aprueba la opción C de este ADR o se reabre ADR-001.
- Si `petspharma-plataforma` sigue activo como producto aparte: hay que decidir cuál es la fuente de verdad del módulo de migración.
- Antes de la fase 4 de ADR-007, cuando se cierre el transporte de la sesión y el aviso de privacidad LFPDPPP.

## Plan
Detalle técnico, archivo por archivo: `docs/plan-migracion-wordpress.md`.

## Actualización 24/12/2026
- **Punto 6, sesión real:** en uso. Vercel reenvía `/api/*` a Render (`vercel.json`), así que la web y la API comparten origen y la sesión viaja en cookies `httpOnly` (ADR-003).
- **Punto 5, redirecciones 301:** todavía no están en `vercel.json`. Hoy solo hay redirecciones en el cliente (`apps/web/src/app/redirects.tsx`) para las rutas viejas del demo y los enlaces de recuperación de contraseña. Las 301 de las URLs de WordPress se configuran en el servidor de Grupo Garvo para el corte: [FALTA DATO] servidor web y formato.
- **Historial de WordPress:** `scripts/migracion/subir-progreso.mjs` sube los registros a webinars y las constancias. Los intentos de examen migrados se guardan en `academia_registros` y su desglose de respuestas lo carga `cargar-respuestas-examen.mjs`; solo lo ve la administración (PR #145). Según el propio script, el avance de lecciones y las inscripciones a cursos de WordPress todavía no se suben.
