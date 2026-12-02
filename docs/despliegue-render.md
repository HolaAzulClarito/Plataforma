# Despliegue: API en Render, web en Vercel, BD en Supabase

```
Navegador ──> Vercel (apps/web, estático) ──fetch──> Render (apps/api, Node) ──> Supabase (Postgres, ADR-007)
                    VITE_API_URL ───────────────────┘   ALLOWED_ORIGINS          DATABASE_URL (rol kiron_api)
```

## 1. API en Render

El repo trae `render.yaml` (Blueprint).

1. En Render: **New → Blueprint** y conecta `HolaAzulClarito/Plataforma`. Para probar antes de mezclar a `main`,
   elige la rama de trabajo en el Blueprint.
2. `ALLOWED_ORIGINS` ya viene en `render.yaml` para el front actual
   (`kiron-plataforma-peyx1u9du-azul-clarito.vercel.app`):
   `https://kiron-plataforma.vercel.app,https://kiron-plataforma-*-azul-clarito.vercel.app`.
   El `*` cubre un solo segmento del host (deploys y ramas del proyecto). Si se conecta un dominio propio, se agrega ahí.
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
| `ALLOWED_ORIGINS` | `https://kiron-plataforma.vercel.app,https://kiron-plataforma-*-azul-clarito.vercel.app` |
| `NODE_ENV` | `production` |

La versión de Node sale de `.node-version` (22); `NODE_VERSION` en Environment la sobrescribe si hace falta.
En el log del deploy debe aparecer `node --env-file-if-exists=.env --enable-source-maps dist/server.mjs`, no `concurrently`.
En Render no hay `.env`: el aviso ".env not found" es normal y las variables salen de **Environment**.

Variables de la API:

| Variable | Obligatoria | Uso |
|---|---|---|
| `PORT` | No (Render la pone) | Puerto de escucha |
| `HOST` | No | Interfaz; vacío = todas |
| `NODE_ENV` | No | `production` en Render |
| `ALLOWED_ORIGINS` | Sí en Render (ya en `render.yaml`) | Orígenes CORS permitidos |
| `DATABASE_URL` | No | Postgres de Supabase con el rol `kiron_api`, pooler en modo transacción (6543). Con valor, el catálogo se lee de la base y una falla responde 503; vacío = datos en memoria |
| `SUPABASE_URL` | No (Etapa 2) | URL del proyecto. Va junto con la llave service_role |
| `SUPABASE_SERVICE_ROLE_KEY` | No (Etapa 2) | Secreta: solo en Render y en el `.env` local, nunca en el repositorio ni con prefijo `VITE_` |
| `AUTH_MODE` | No | `demo` (por defecto). `supabase` se rechaza al arrancar hasta la Etapa 2 |
| `MARCA` | No | `kiron` (por defecto), `petspharma` o `vetspharma` |

Plantilla sin valores en `apps/api/.env.example`. Estrategia de datos de prueba y limpieza: `supabase/README.md`.

Render es el único entorno de la API en producción. La función de Vercel (`api/[...path].ts`) se retiró el 02/12/2026:
Vercel solo sirve la web estática y `/api` no existe ahí.

En local, `npm run dev:api` y `npm start` cargan `apps/api/.env` si existe (`--env-file-if-exists`, Node 22.9 o superior).
Las variables que ya vienen en el entorno tienen prioridad sobre el archivo.

### Plan gratuito
La instancia se duerme tras un rato sin tráfico y la primera petición tarda en despertar (del orden de un minuto).
Mientras tanto el sitio muestra "Cargando…" y, si vence, el aviso con **Reintentar**. Para demos con cliente, abre
`/api/health` unos minutos antes o sube a un plan de pago ([FALTA DATO: precio vigente en MXN]).

Los datos siguen en memoria: se reinician en cada deploy y cada vez que la instancia se duerme.

## 2. Web en Vercel (proyecto existente)

En el proyecto de Vercel que ya existe, agrega en **Settings → Environment Variables** (Production y Preview):

```
VITE_API_URL=https://plataforma-voz1.onrender.com
```

Sin `/api` y sin barra final. Es una variable de build: hay que **redeployar** para que tome efecto.
Sin esta variable el front pide `/api` a Vercel, que no tiene API y contesta con error; desde esta rama eso se muestra como
"No pudimos cargar esta información" en vez de dejar las secciones en blanco.

## 3. Supabase (ADR-007, aprobado)

1. Crea el proyecto en la región **us-east-1**. Guarda la contraseña de la BD en el gestor de contraseñas del equipo.
2. Aplica todas las migraciones de `supabase/migrations`, en orden:
   - Con la CLI: `npx supabase link --project-ref <ref>` y `npx supabase db push`.
   - O en el **SQL Editor**: pega cada archivo en orden de nombre.
3. Carga el catálogo: `npm run supabase:seed` genera `supabase/seed.sql`; pégalo en el SQL Editor (es idempotente).
4. Activa el rol de la API con una contraseña generada en el gestor del equipo (`supabase/README.md`, "Rol de la API").
5. Cadena del pooler (Connect → Transaction pooler, puerto 6543) con el usuario `kiron_api.<ref>` en lugar de `postgres.<ref>`.
   Va en `DATABASE_URL` de Render y de tu `apps/api/.env`. Empieza por el proyecto **de pruebas**.

Las tablas quedan con RLS activo. La única política es de lectura del catálogo para `kiron_api`: la llave `anon` no expone nada aunque se filtre.
