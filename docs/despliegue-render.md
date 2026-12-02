# Despliegue: API en Render, web en Vercel, BD en Supabase

```
Navegador ──> Vercel (apps/web, estático) ──fetch──> Render (apps/api, Node) ──> Supabase (Postgres, ADR-007)
                    VITE_API_URL ───────────────────┘   ALLOWED_ORIGINS          DATABASE_URL (pendiente)
```

## 1. API en Render

El repo trae `render.yaml` (Blueprint).

1. En Render: **New → Blueprint** y conecta `HolaAzulClarito/Plataforma`. Para probar antes de mezclar a `main`,
   elige la rama de trabajo en el Blueprint.
2. `ALLOWED_ORIGINS` ya viene en `render.yaml` para el front actual
   (`kiron-plataforma-peyx1u9du-azul-clarito.vercel.app`):
   `https://kiron-plataforma.vercel.app,https://kiron-plataforma-*-azul-clarito.vercel.app`.
   El `*` cubre un solo segmento del host (deploys y ramas del proyecto). Si se conecta un dominio propio, se agrega ahí.
   Render solo pide `DATABASE_URL`: déjala vacía por ahora (la API usa datos en memoria).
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
En el log del deploy debe aparecer `node --enable-source-maps dist/server.mjs`, no `concurrently`.

Variables de la API:

| Variable | Obligatoria | Uso |
|---|---|---|
| `PORT` | No (Render la pone) | Puerto de escucha |
| `HOST` | No | Interfaz; vacío = todas |
| `NODE_ENV` | No | `production` en Render |
| `ALLOWED_ORIGINS` | Sí en Render (ya en `render.yaml`) | Orígenes CORS permitidos |
| `DATABASE_URL` | No | Supabase (ADR-007); aún no se usa |

Agrega `HOST` y `DATABASE_URL` a `apps/api/.env.example` (no se editó desde aquí por permisos del archivo).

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
Sin esta variable el front pide `/api` a Vercel, que contesta con `index.html`; desde esta rama eso se muestra como
"No pudimos cargar esta información" en vez de dejar las secciones en blanco.

## 3. Supabase (preparativos, ADR-007 propuesto)

1. Crea el proyecto en la región **us-east-1**. Guarda la contraseña de la BD en el gestor de contraseñas del equipo.
2. Aplica el esquema de la fase 1:
   - Con la CLI: `npx supabase link --project-ref <ref>` y `npx supabase db push`.
   - O en el **SQL Editor**: pega `supabase/migrations/20261201000000_catalogo.sql`.
3. Carga el catálogo: `npm run supabase:seed` genera `supabase/seed.sql`; pégalo en el SQL Editor (es idempotente).
4. Copia la cadena del pooler (Connect → Transaction pooler, puerto 6543). Se pondrá en `DATABASE_URL` de Render
   cuando la API tenga el repositorio de la fase 1; hoy no hace falta.

Las tablas quedan con RLS activo y sin políticas: la llave `anon` no expone nada aunque se filtre.
