# Plan técnico: migración de WordPress en la plataforma (ADR-008)

Azul Clarito · 01/12/2026 · Borrador interno. Fuente: `Kiron_Migracion_WordPress_v1_24-11-2026` (código y `docs/migracion-kiron.md`)
comparado contra `apps/api`, `apps/web`, `packages/shared` y `supabase/`. No se revisó la exportación de datos.

> **Estado al 02/12/2026.** ADR-007 y ADR-008 aprobados. Hecho en la Etapa 1: 0.1, 1.2 (marcas, renombre y rol propio, que se
> llama `kiron_api`), 1.3 (funciones movidas a `legado` y `legado.mapa_cursos`) y `public.perfiles` / `public.intentos_login`
> de 1.4, con las reglas de ADR-008. Las secciones 2 en adelante siguen pendientes. Detalle en `supabase/README.md`.
>
> **Cambio al 04/12/2026.** Vercel quedó retirado (web y API). Render es solo un entorno provisional de pruebas (API y web). La producción
> definitiva será el servidor propio de Grupo Garvo (`docs/despliegue-render.md`, sección 4).
> Donde este plan dice `vercel.json` (redirecciones 301 en 2, 3.1 y 3.4; rewrite de `/api` en 3.3), léase la configuración
> del servidor web de Grupo Garvo. [FALTA DATO] servidor web y formato. H-024 (anonimización sin borrar constancias, exámenes
> incluidos, y guardas para que la nueva carga respete `legado.anonimizaciones`) ya está en
> `20261204000000_h024_anonimizacion.sql`. `vercel.json` queda obsoleto; no se ha borrado.

## 0. Antes de empezar (personas)

| # | Qué | Quién | Bloquea |
|---|---|---|---|
| 0.1 | Aprobar ADR-007 y ADR-008 | Tech lead | Todo |
| 0.2 | Convenio de encargado con Pet's Pharma firmado (R-09) | Account Lead | Cargar datos reales |
| 0.3 | Supabase fuera del plan gratuito (R-10) | Account Lead | Cargar datos reales |
| 0.4 | Las 6 decisiones de la guía (constancias dobles, regla de webinar, diseños clásicos, lecciones sin módulo, roles personalizados, hueco de la constancia de webinar) | Account Lead con Kirón | Pasos 5 y 6 |
| 0.5 | Confirmar si `petspharma-plataforma` sigue activo | Tech lead | Fuente de verdad del módulo |

Todo lo anterior al paso 5 se puede hacer en un proyecto de Supabase **de pruebas** con `generar-muestra-ficticia.mjs`.

---

## 1. SQL: qué se reutiliza en `supabase/migrations`

### 1.1 Se reutiliza directo

`20261125000000_migracion_legado.sql`, completo:

| Objeto | Reutilizable | Nota |
|---|---|---|
| Esquema `legado` y sus permisos por defecto | Sí | |
| `legado.usuarios`, `password_legado` | Sí | Dependen de `auth.users`, que ya existe en cualquier proyecto Supabase |
| `legado.cursos`, `inscripciones`, `avance_lecciones`, `intentos_examen`, `respuestas_examen` | Sí | Copia fiel; se transforma después al modelo propio (fase 2) |
| `legado.constancias_cursos`, `plantillas_certificado`, `webinars`, `registros_webinar`, `calificaciones_curso` | Sí | |
| `legado.redirecciones`, `legado.conciliacion` | Sí | |
| Vista `legado.constancias_unificadas` | Sí | |
| Bloque RLS + `revoke` | Sí | Mismo criterio que ADR-007: RLS activo y sin políticas |
| `legado_hashes_por_email`, `legado_marcar_migrado` | Sí, con un ajuste opcional | Ver 1.3 |

### 1.2 Ajustes obligatorios

1. **Crear `public.marcas` antes.** No existe en esta plataforma. Migración nueva `20261202000000_marcas.sql`:

   ```sql
   create table if not exists public.marcas (
     id      text primary key check (id in ('kiron', 'petspharma', 'vetspharma')),
     nombre  text not null,
     dominio text
   );
   insert into public.marcas (id, nombre, dominio) values
     ('kiron', 'Laboratorios Kirón', 'kironmexico.com'),
     ('petspharma', 'Pet''s Pharma', null),
     ('vetspharma', 'Vets Pharma', null)
   on conflict (id) do nothing;
   alter table public.marcas enable row level security;
   ```
   [FALTA DATO] dominios de Pet's Pharma y Vets Pharma.

2. **Renombrar el archivo** a `20261202000100_migracion_legado.sql`. Con la fecha original (25/11) queda antes de
   `20261201000000_catalogo.sql`. En un proyecto que ya tenga el catálogo aplicado, `supabase db push` lo rechaza o pide `--include-all`.

3. **Permisos para el rol de la API.** El SQL solo da permisos a `service_role`. ADR-007 conecta la API por `DATABASE_URL`
   (pooler, puerto 6543). Si el usuario es `postgres`, no hace falta nada. Si se crea un rol propio (recomendado, p. ej. `kiron_api`), agregar:

   ```sql
   grant usage on schema legado to kiron_api;
   grant select on legado.constancias_cursos, legado.cursos, legado.constancias_unificadas to kiron_api;
   grant execute on function public.legado_hashes_por_email(text), public.legado_marcar_migrado(text, bigint) to kiron_api;
   ```

### 1.3 Ajustes recomendados

- **Mover las dos funciones a `legado`.** En esta plataforma la API usa SQL directo, no `rpc()` de PostgREST, así que no necesitan
  vivir en `public`, que es el esquema expuesto. Ya tienen `revoke` para `anon` y `authenticated`; moverlas solo reduce superficie.
- **Mapa de cursos.** Falta en el paquete y es necesario para la fase 2. Las constancias de curso se ligan por `curso_wp_id`; la plataforma usa `slug`:

  ```sql
  create table legado.mapa_cursos (
    marca       text   not null references public.marcas (id),
    curso_wp_id bigint not null,
    slug        text   not null, -- slug de public.cursos (fase 2) / apps/api/src/data/real/cursos.json
    primary key (marca, curso_wp_id)
  );
  ```
  Se llena a mano: 22 cursos en WordPress (14 publicados).

### 1.4 Lo que el paquete no trae y hay que escribir

| Falta | Fase ADR-007 | Contenido |
|---|---|---|
| `public.perfiles` | 4 | `id uuid references auth.users`, `marca`, `nombre`, `cedula`, `nivel`, `perfil_completo`, `rol` |
| `public.constancias` | 3 | `folio text primary key`, `cuenta_id` (`on delete set null`, nunca `cascade`: H-024), `tipo`, `ref`, `titulo`, `fecha`, `origen` (`migrada`, `academia`, `webinar`), `plantilla`, `folio_original` |
| `public.intentos_login` | 4 | Para el bloqueo por intentos (H-002). En memoria no sirve: Render duerme y reinicia |
| SQL de transformación `legado → public` | 3 | Constancias de curso (conservan el folio) y de webinar (folio `KI-` nuevo) |

---

## 2. Scripts: qué cambia

Destino: `scripts/migracion/` en la raíz del monorepo. Dependencias de la raíz: `npm i -D csv-parse postgres`.

| Script | Cambio |
|---|---|
| `importar-legado.mjs` | Ninguno. Usa la conexión **directa** (5432), no el pooler: con el pooler en modo transacción, `postgres` necesitaría `prepare: false` |
| `generar-muestra-ficticia.mjs` | Ninguno |
| `crear-cuentas.mjs` | (a) Renombrar `NEXT_PUBLIC_SUPABASE_URL` a `SUPABASE_URL`. (b) **Corregir el bug de mayúsculas:** `where lower(email) = ${u.email}` no pasa el correo a minúsculas. Supabase guarda el correo en minúsculas, así que a un usuario con mayúsculas en WordPress no se le encuentra la cuenta, `createUser` responde "already registered", la segunda búsqueda vuelve a fallar y queda como error. Usar `lower(${u.email})` en las dos consultas. (c) Pasar `perfil_completo`, `origen` y `marca_origen` a `app_metadata`, o a `public.perfiles` si la fase 4 ya existe |
| `generar-redirecciones.mjs` | Escribe el bloque `redirects` de `vercel.json` en lugar de `src/modulos/migracion/redirecciones-kiron.json` (ver 3.4). Quitar el prefijo `/es` de `destino_final` |
| `wordpress/exportar-kiron.php` | Se copia solo como referencia. Corre en el servidor de Kirón |
| `importar-webinars.mjs` (nuevo, 09/12/2026) | Webinars visibles en la plataforma (`public.webinars`) desde las carpetas que entrega Kirón (anteriores con video y próximos) y `webinars.csv` del export, que da fecha, slug y ponente. Dos pasos: `preparar` escribe una hoja de revisión (CSV) sin conectarse; `cargar` valida toda la hoja, sube cada banner al bucket `webinars` y da de alta los que no existen (con `--actualizar` también reescribe los existentes). Misma guarda que los demás: solo pruebas, salvo `--produccion=<ref>`. Las grabaciones entran publicadas con su video de YouTube; el próximo, por Facebook Live |

---

## 3. API: de Next.js a Hono

### 3.1 Equivalencias

| Paquete (Next.js) | Plataforma (Hono) | Tipo de cambio |
|---|---|---|
| `servidor/password-wordpress.ts` | `apps/api/src/modules/migracion/password-wordpress.ts` | Copia; se quita `import "server-only"` |
| `servidor/iniciar-sesion-legado.ts` | `apps/api/src/modules/migracion/service.ts` (`migrarPasswordLegado`) | Reescritura menor: SQL directo con `lib/db.ts` en vez de `rpc()`; `lib/supabase-admin.ts` para `updateUserById` |
| Caso de uso de login (T-010, en Next) | `apps/api/src/modules/auth/routes.ts` + `service.ts` | Nuevo |
| `redireccion-legado.ts` llamado desde `src/proxy.ts` | `vercel.json` (`redirects`) + respaldo en `apps/web/src/app/redirects.tsx` | Se traduce a configuración, no a Hono (ver 3.4) |
| `redirecciones-kiron.json` (hoy `{}`) | Se elimina | Su contenido va a `vercel.json` |
| `/[idioma]/verificar/[folio]` | `GET /api/constancias/:folio` (ya existe) + `apps/web` `/verificar/:folio` | Ampliar el formato del folio |
| `server-only` | Regla de ESLint `no-restricted-imports` en `apps/web` y `packages/shared` que prohíbe `bcryptjs`, `@supabase/supabase-js`, `postgres` y `apps/api/**` | Nuevo |
| `process.env.*` sueltos | `env.ts` (Zod) | Ajuste |

### 3.2 Archivos nuevos en `apps/api`

```
src/env.ts                          + SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, AUTH_MODE ("demo" | "supabase", por defecto "demo")
src/lib/db.ts                       cliente postgres con DATABASE_URL (pooler 6543, prepare: false). Lo pide ADR-007 de todos modos
src/lib/supabase-admin.ts           createClient(SUPABASE_URL, SERVICE_ROLE) con autoRefreshToken/persistSession en false
src/lib/session.ts                  readSession / requireSession: reemplazan readRole / requireRole cuando AUTH_MODE=supabase
src/modules/migracion/password-wordpress.ts
src/modules/migracion/service.ts    migrarPasswordLegado(email, password, marca) -> ResultadoMigracion (mismo tipo del paquete)
src/modules/auth/routes.ts          POST /api/auth/sesion, POST /api/auth/salir, POST /api/auth/recuperar, GET /api/auth/yo
src/modules/auth/service.ts         signInWithPassword + respaldo legado + intentos fallidos
tests/migracion/password-wordpress.test.ts   (20 pruebas, copia)
tests/migracion/migrar-password.test.ts      (5 pruebas, se reescriben los mocks: de rpc a SQL)
tests/auth.test.ts                           (nuevas: mensaje genérico, bloqueo, perfil incompleto)
```

Dependencias de `apps/api`: `bcryptjs`, `@supabase/supabase-js`, `postgres`. `scripts/build.mjs` (esbuild) las empaqueta sin cambios:
`bcryptjs` es JavaScript puro.

### 3.3 Contrato propuesto de sesión (para `packages/shared/src/api.ts`)

```
POST /api/auth/sesion      { email, password }
  200 { rol: "mvz" | "admin", perfilCompleto: boolean, nombre: string | null }  + cookies httpOnly de sesión
  401 { error: "Correo o contraseña incorrectos" }    (mismo mensaje para todo: sin legado, no coincide, sin cuenta)
  429 { error: "Demasiados intentos. Intenta más tarde." }   (H-002)
POST /api/auth/salir       204
POST /api/auth/recuperar   { email }  -> 202 siempre (plan B de R-04: correo de restablecimiento)
POST /api/auth/restablecer { token, password } -> 200 | 400 enlace o contraseña   (descarta el hash de WordPress del
                           correo antes de fijar la nueva: la contraseña vieja ya no puede pisarla; cierra todas las sesiones)
GET  /api/auth/yo          200 { rol, perfilCompleto, nombre } | 401
PATCH /api/me/perfil       { nombre?, cedula, nivel } -> 200   (completar perfil del médico migrado)
```

Flujo de `POST /api/auth/sesion`, igual al del paquete:
1. `signInWithPassword`.
2. Si responde `invalid_credentials`: `migrarPasswordLegado(email, password, marca)`. La marca sale de una variable de la API
   (`MARCA=kiron`), no del dominio de la petición.
3. Si `estado === "migrada"`: segundo `signInWithPassword`.
4. Cualquier otro caso: 401 genérico y se suma el intento fallido.
5. Nunca se registran contraseña, hash ni correo (mismo criterio que `onError` en `app.ts`).

**Casos que el paquete no cubre:**
- Supabase Auth rechaza contraseñas de más de 72 bytes y de menos de 6 caracteres (mínimo por defecto). Si la contraseña de WordPress
  no cumple, `updateUserById` falla y hoy el código lanza una excepción (500). Debe responder 401 genérico y mandar al flujo de
  restablecimiento. [FALTA DATO] mínimo configurado en el proyecto de Supabase.
- `admin` e `instructor` nunca se otorgan desde `perfil_sugerido` (guía, 3.3). `rol` sale de `public.perfiles` y lo da de alta el equipo con doble factor.

**Middlewares (`app.ts`):**
```
.use("/api/*", AUTH_MODE === "supabase" ? readSession : readRole)
.use("/api/me/*", AUTH_MODE === "supabase" ? requireSession("mvz") : requireRole("mvz"))
.use("/api/admin/*", AUTH_MODE === "supabase" ? requireSession("admin") : requireRole("admin"))
.route("/api", authPublic)
```
`cors()` deja de necesitar `X-Demo-Role` en `allowHeaders` cuando `AUTH_MODE=supabase`. `DEMO_USER.name` (`ME` en las rutas `/me`) se
reemplaza por el id de la sesión: es el cambio más grande de la fase 4 y toca todos los servicios `*Me`.

**Transporte de la sesión (decisión del Tech lead, ver ADR-008):** recomiendo agregar a `vercel.json` un rewrite
`{ "source": "/api/:path*", "destination": "https://plataforma-voz1.onrender.com/api/:path*" }` y dejar `VITE_API_URL` vacío. Así las
cookies son del mismo sitio. Alternativa: token `Bearer` en memoria del navegador con refresh en cookie; es más código en la web y más
expuesto a XSS.

### 3.4 Verificación de folios y redirecciones

**`packages/shared/src/api.ts`:**
```ts
export const FOLIO_KI_RE = /^KI-\d{4}-\d{6}$/;
export const FOLIO_TUTOR_RE = /^[a-f0-9]{16}$/;
/* "ki-2026-000123 " -> "KI-2026-000123"; "94892857B061AE68" -> "94892857b061ae68"; otro -> null */
export const normalizeFolio = (raw: string): string | null => { ... };
```
Se mantiene `FOLIO_RE` como alias de `FOLIO_KI_RE` mientras se actualizan los usos. [FALTA DATO] confirmar que los 3,176 `cert_hash`
miden 16 caracteres: `select length(folio), count(*) from legado.constancias_cursos group by 1`. El paquete acepta de 8 a 64 en la
redirección; conviene usar el mismo patrón en los dos lados.

**`apps/api/src/modules/constancias/routes.ts`:** `FolioParam` usa `normalizeFolio` en lugar de `toUpperCase()` + `FOLIO_RE`.

**`apps/api/src/modules/constancias/service.ts`:**
- `verifyFolio`: si el folio es de Tutor y todavía no existe `public.constancias` (fase 3), lee `legado.constancias_cursos` unida con
  `legado.cursos` y aplica `shortName()` a `nombre_titular`. Esto permite publicar la verificación de constancias migradas **antes** de la fase 3.
- `nextFolio`: filtrar con `FOLIO_KI_RE` antes de calcular el consecutivo (bug descrito en ADR-008).

**Redirecciones 301 (H-042), fuera de Hono:** Hono solo recibe `/api/*`; las direcciones viejas de kironmexico.com llegan a Vercel.
`generar-redirecciones.mjs` escribe en `vercel.json`:

```json
"redirects": [
  { "source": "/certificado-de-tutor", "has": [{ "type": "query", "key": "cert_hash", "value": "(?<folio>[a-fA-F0-9]{16})" }],
    "destination": "/verificar/:folio", "statusCode": 301 },
  { "source": "/certificado-de-tutor", "destination": "/verificar", "statusCode": 301 },
  { "source": "/producto/kirosol", "destination": "/producto/kirosol", "statusCode": 301 }
]
```
- El ejemplo de `kirosol` es ilustrativo. Si origen y destino coinciden, no se escribe la regla (evita ciclos).
- Vercel no pasa a minúsculas la captura del folio. `normalizeFolio` lo hace en la web y en la API.
- Las 4 pruebas de `redireccion-legado.test.ts` se reescriben contra el generador: entrada filas → salida `redirects`.

---

## 4. Frontend (React Router 7)

| Archivo | Cambio |
|---|---|
| `features/academia/Verificar.tsx` | Usar `normalizeFolio()` en lugar de `.trim().toUpperCase()` (hoy un `cert_hash` se manda en mayúsculas y la API lo rechaza con 400). Placeholder `KI-2026-000000 o folio anterior`. El texto de error ya dice que las migradas conservan su folio; mostrar el formato de 16 caracteres. Si `origen === "migrada"`, mostrar "Constancia emitida en el sitio anterior" |
| `app/redirects.tsx` | En `redirectTarget`: `/certificado-de-tutor` con `?cert_hash=` → `/verificar/<folio>`; sin folio válido → `/verificar`. Es el respaldo para previews de Vercel y para enlaces que lleguen sin pasar por la 301. Pruebas en `router.test.tsx` |
| `i18n/extra-academia.ts` | Textos nuevos de verificación y login (los tests de i18n fallan si faltan) |
| `features/auth/LoginModal.tsx` (`MvzLogin`) | Si `VITE_AUTH_MODE=supabase`: formulario real que llama `apiPost("/api/auth/sesion")`, sin valores escritos, con error genérico y `aria-live`, y enlace "¿Olvidaste tu contraseña?" a `/api/auth/recuperar`. El texto "Si ya tenías cuenta en el sitio actual, entra con la misma contraseña." ya existe y se conserva. Si `perfilCompleto === false`, navegar a `/panel/perfil?completar=1` |
| `features/auth/LoginModal.tsx` (`AdminLogin`) | Doble factor real. [FALTA DATO] proveedor de 2FA (Supabase MFA TOTP es la opción natural) |
| `state/session.ts` | `role` sale de `GET /api/auth/yo` al cargar la app, no de `session.login(role)`. `RequireRole` deja de iniciar sesión simulada y abre el login |
| `lib/api.ts` | `credentials: "include"`; dejar de enviar `X-Demo-Role` con `AUTH_MODE=supabase`; un 401 en `/api/me` o `/api/admin` abre el login |
| `features/panel/PanelPage.tsx` | Subruta `perfil` para completar cédula, nivel académico y nombre (6,190 cuentas sin nombre). Constancias con `origen: "migrada"` con su distintivo |
| `features/academia/print.ts` | Constancias migradas con plantilla clásica de Tutor: plantilla genérica de Kirón hasta que se resuelva la decisión 3. El QR apunta a `/verificar/<cert_hash>` |
| `apps/web/vite.config` / `.env` | `VITE_AUTH_MODE` (`demo` por defecto) |

---

## 5. Orden de trabajo

| Paso | Qué | Depende de | Se prueba con |
|---|---|---|---|
| 1 | `marcas` + `legado` (renombrado) en el proyecto de pruebas | 0.1 | `supabase db push`; `anon` sin acceso al esquema |
| 2 | Scripts en `scripts/migracion/` con los ajustes de la sección 2 | 1 | Muestra ficticia de 200 usuarios, incluidos correos con mayúsculas |
| 3 | `normalizeFolio` en shared; verificación de folios de Tutor desde `legado`; `Verificar.tsx`; respaldo en `redirects.tsx` | 1 | Pruebas de shared, API y web |
| 4 | Generador de las redirecciones 301 para el servidor de Grupo Garvo | 2, revisión de `destino_final` por el equipo, formato del servidor | Entorno de pruebas con las 465 rutas |
| 5 | Fase 3: `public.constancias` + transformación `legado → public` | 0.4, ADR-007 fase 3 | Conciliación: 3,176 de curso + 18,866 de webinar |
| 6 | Fase 4: `perfiles`, módulos `auth` y `migracion`, sesión, login real, completar perfil, bloqueo | ADR-008 aprobado, aviso de privacidad LFPDPPP | 25 pruebas portadas + nuevas de `auth` |
| 7 | Carga real: `importar-legado.mjs` y `crear-cuentas.mjs --simular` y luego sin simular, en producción | 0.2, 0.3 | Conciliación con código 0 |
| 8 | Corte: mantenimiento en WordPress, nueva exportación, segunda carga, conciliación, DNS de kironmexico.com al servidor de Grupo Garvo | 7 | Verificar 10 folios reales y 20 redirecciones al azar |

Los pasos 1 a 4 no necesitan datos reales ni la fase 4, y ya permiten mostrar la verificación de constancias migradas.

## 6. Riesgos nuevos

| # | Riesgo | Mitigación |
|---|---|---|
| 1 | Cookies entre dominios distintos de web y API bloqueadas por el navegador | En producción, web y API en el mismo origen del servidor de Grupo Garvo. En pruebas (Render), [FALTA DATO] |
| 2 | Render se duerme en el plan gratuito y el primer login tarda cerca de un minuto | Solo afecta pruebas: producción va en el servidor de Grupo Garvo |
| 3 | `crear-cuentas.mjs` falla con correos en mayúsculas | Corrección de la sección 2 |
| 4 | Contraseñas de WordPress fuera de la política de Supabase | 401 genérico y restablecimiento (3.3) |
| 5 | Dos copias del módulo de migración (aquí y en `petspharma-plataforma`) | Decisión 0.5 |
| 6 | `user_metadata` editable por el usuario | `app_metadata` o `public.perfiles` (ADR-008, punto 8) |
