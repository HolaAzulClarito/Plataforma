# Despliegue: pruebas en Render, producción en el servidor de Grupo Garvo, BD en Supabase

| Entorno | Dónde | Estado |
|---|---|---|
| Pruebas (provisional) | Render: API (Web Service) y web estática | En uso. Solo para pruebas y demos; no es producción |
| Producción (definitivo) | Servidor propio de Grupo Garvo: API y web | Pendiente. Ver sección 4 |
| Vercel | — | Retirado (web y API). `vercel.json` es **obsoleto**: queda en el repo sin uso y no se debe editar |

```
Pruebas:     Navegador ──> Render (apps/web, estático) ──fetch──> Render (apps/api, Node) ──> Supabase (Postgres, ADR-007)
                                VITE_API_URL ─────────────────┘   ALLOWED_ORIGINS          DATABASE_URL (rol kiron_api)
Producción:  Navegador ──> Servidor de Grupo Garvo (web + /api, mismo origen) ──> Supabase
```

## 1. API de pruebas en Render

El repo trae `render.yaml` (Blueprint).

1. En Render: **New → Blueprint** y conecta `HolaAzulClarito/Plataforma`. Para probar antes de mezclar a `main`,
   elige la rama de trabajo en el Blueprint.
2. `ALLOWED_ORIGINS` debe tener la URL de la web de pruebas en Render: PENDIENTE [FALTA DATO]. `render.yaml` todavía trae los
   dominios de Vercel, que ya no se usan; hay que reemplazarlos. El `*` cubre un solo segmento del host.
   Render solo pide `DATABASE_URL`: vacía = datos en memoria. Con valor, usa el rol `kiron_api` (sección 3).
3. Deploy. Comprueba `https://<servicio>.onrender.com/api/health` → `{"ok":true,...}`.

Qué hace el Blueprint:

| Paso | Comando |
|---|---|
| Build | `npm ci --include=dev && npm run build -w @kiron/api` (esbuild → `apps/api/dist/server.mjs`) |
| Start | `npm run start:prod -w @kiron/api` (`node dist/server.mjs`) |
| Health check | `/api/health` |
| Redeploy automático | Solo si cambian `apps/api`, `packages/shared`, `package*.json` o `render.yaml` |

### Servicio creado a mano (sin Blueprint)
El servicio actual (`https://plataforma-voz1.onrender.com`) se creó desde **New → Web Service**, así que Render no lee
`render.yaml`. Configúralo en **Settings** y **Environment**:

| Campo | Valor |
|---|---|
| Build Command | `npm ci --include=dev && npm run build -w @kiron/api` |
| Start Command | `npm start` (arranca `node dist/server.mjs`; nunca `npm run dev`) |
| Health Check Path | `/api/health` |
| `ALLOWED_ORIGINS` | URL de la web de pruebas en Render: [FALTA DATO] |
| `NODE_ENV` | `test` (Render es de pruebas en modo demo: con `production` la API no arranca y con `development` quedaría público `/api/demo/reset`) |

La versión de Node sale de `.node-version` (22); `NODE_VERSION` en Environment la sobrescribe si hace falta.
En el log del deploy debe aparecer `node --env-file-if-exists=.env --enable-source-maps dist/server.mjs`, no `concurrently`.
En Render no hay `.env`: el aviso ".env not found" es normal y las variables salen de **Environment**.

Variables de la API (las mismas en pruebas y en producción):

| Variable | Obligatoria | Uso |
|---|---|---|
| `PORT` | No (Render la pone) | Puerto de escucha |
| `HOST` | No | Interfaz; vacío = todas |
| `NODE_ENV` | **Sí** | `development`, `test` o `production`; sin valor la API no arranca. Render de pruebas: `test`. Con `production` exige `AUTH_MODE=supabase`. `npm run dev` la toma de `apps/api/config/desarrollo.env` |
| `ALLOWED_ORIGINS` | Sí si la web vive en otro origen | Orígenes CORS permitidos |
| `DATABASE_URL` | Con `AUTH_MODE=supabase` | Postgres de Supabase con el rol `kiron_api`, pooler en modo transacción (6543). Con valor, el catálogo se lee de la base y una falla responde 503; vacío = datos en memoria |
| `SUPABASE_URL` | Con `AUTH_MODE=supabase` | URL del proyecto. Va junto con la llave service_role |
| `SUPABASE_SERVICE_ROLE_KEY` | Con `AUTH_MODE=supabase` | Secreta: solo en el entorno de la API y en el `.env` local, nunca en el repositorio ni con prefijo `VITE_` |
| `LOGIN_HMAC_SECRET` | Con `AUTH_MODE=supabase` | Secreta, mínimo 32 caracteres: HMAC del correo en `public.intentos_login` (bloqueo de H-002). Si cambia, se reinician los conteos |
| `AUTH_MODE` | No | `demo` (por defecto, rol simulado) o `supabase` (sesión real en cookies, rutas `/api/auth/*`). Con `supabase` la API no arranca sin `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` y `LOGIN_HMAC_SECRET`. `demo` con `NODE_ENV=production` se rechaza |
| `MARCA` | No | `kiron` (por defecto), `petspharma` o `vetspharma` |

Plantilla sin valores en `apps/api/.env.example`. Estrategia de datos de prueba y limpieza: `supabase/README.md`.

En local, `npm run dev:api` y `npm start` cargan `apps/api/.env` si existe (`--env-file-if-exists`, Node 22.9 o superior).
Las variables que ya vienen en el entorno tienen prioridad sobre el archivo.

### Plan gratuito
La instancia se duerme tras un rato sin tráfico y la primera petición tarda en despertar (del orden de un minuto).
Mientras tanto el sitio muestra "Cargando…" y, si vence, el aviso con **Reintentar**. Para demos con cliente, abre
`/api/health` unos minutos antes. Como Render es solo para pruebas, no hace falta un plan de pago.

## 2. Web de pruebas en Render

Vercel quedó retirado: la web estática de pruebas también vive en Render. URL del servicio: PENDIENTE [FALTA DATO].

| Campo | Valor |
|---|---|
| Build Command | `npm ci --include=dev && npm run build -w @kiron/web` |
| Publish Directory | `apps/web/dist` |
| Rewrite | `/*` → `/index.html` (la SPA resuelve sus rutas en el navegador) |
| `VITE_API_URL` | `https://plataforma-voz1.onrender.com` (sin `/api` y sin barra final) |

`VITE_API_URL` es una variable de build: hay que volver a desplegar para que tome efecto. Sin ella el front pide `/api` a
su propio dominio, que no tiene API; eso se muestra como "No pudimos cargar esta información" en vez de dejar las secciones
en blanco.

## 3. Supabase (ADR-007, aprobado)

1. Crea el proyecto en la región **us-east-1**. Guarda la contraseña de la BD en el gestor de contraseñas del equipo.
2. Aplica todas las migraciones de `supabase/migrations`, en orden:
   - Con la CLI: `npx supabase link --project-ref <ref>` y `npx supabase db push`.
   - O en el **SQL Editor**: pega cada archivo en orden de nombre.
3. Carga el catálogo: `npm run supabase:seed` genera `supabase/seed.sql`; pégalo en el SQL Editor (es idempotente).
4. Activa el rol de la API con una contraseña generada en el gestor del equipo (`supabase/README.md`, "Rol de la API").
5. Cadena del pooler (Connect → Transaction pooler, puerto 6543) con el usuario `kiron_api.<ref>` en lugar de `postgres.<ref>`.
   Va en `DATABASE_URL` del entorno de la API y de tu `apps/api/.env`. Empieza por el proyecto **de pruebas**.

Las tablas quedan con RLS activo. La única política es de lectura del catálogo para `kiron_api`: la llave `anon` no expone nada aunque se filtre.

## 4. Producción: servidor propio de Grupo Garvo (pendiente)

El entorno definitivo de la API y la web es el servidor de Grupo Garvo. Lo que ya está decidido:

- API: el mismo paquete (`apps/api/dist/server.mjs`) con Node 22.9 o superior y las variables de la sección 1.
- Web: `apps/web/dist` servido como estático, con todas las rutas hacia `index.html`.
- Web y API en el **mismo origen** (`/api` del mismo dominio): `VITE_API_URL` vacío y la sesión de la Etapa 2 viaja en
  cookies del mismo sitio.
- Las 465 redirecciones 301 de kironmexico.com (H-042) se configuran en el servidor web, no en Vercel (ADR-008).
- Base de datos: Supabase con el rol `kiron_api` (ADR-007).
- El día del corte, kironmexico.com apunta a este servidor.

PENDIENTE hasta confirmación del equipo [FALTA DATO]: sistema operativo, servidor web o proxy inverso, formato de las
redirecciones 301, administrador de procesos, certificados HTTPS, ubicación (la región de Supabase se eligió por cercanía
a Render) y quién lo opera.
