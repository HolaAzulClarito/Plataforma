# Despliegue: pruebas en Render, producción en el servidor de Grupo Garvo, BD en Supabase

| Entorno | Dónde | Estado |
|---|---|---|
| Pruebas (provisional) | API en Render (`https://plataforma-30gs.onrender.com`); web en Vercel (`https://kiron-plataforma.vercel.app`) | En uso. Solo para pruebas; no es producción |
| Producción (definitivo) | Servidor propio de Grupo Garvo: API y web | Pendiente. Ver sección 4 |
| Web estática en Render (`kiron-web` de `render.yaml`) | — | Alternativa a Vercel; hoy sin uso |

```
Pruebas, modo demo:      Navegador ──> Render (apps/web) ──fetch a VITE_API_URL──> Render (apps/api) ──> Supabase
Pruebas, modo supabase:  Navegador ──> Vercel (apps/web)  /api/* ──rewrite──> Render (apps/api) ──> Supabase (Postgres + Auth)
                                       mismo origen: las cookies de sesión viajan              DATABASE_URL (rol kiron_api)
Producción:              Navegador ──> Servidor de Grupo Garvo (web + /api, mismo origen) ──> Supabase
```

**Sesión real (Etapa 2) y cookies.** Con `AUTH_MODE=supabase` la sesión viaja en cookies httpOnly con `SameSite=Lax` y,
fuera de desarrollo, `Secure` y prefijo `__Host-`. El navegador solo las manda dentro del mismo sitio, y dos subdominios
de `onrender.com` son sitios distintos (está en la lista de sufijos públicos). Por eso, en modo supabase, la web **no** usa
`VITE_API_URL`: llama a `/api` de su propio dominio y Vercel reescribe `/api/*` hacia la API (`vercel.json`, sección 2).

### Web de pruebas en Vercel (en uso)

- `vercel.json` reenvía `/api/:path*` a `https://plataforma-30gs.onrender.com/api/:path*`. Si la API cambia de dirección,
  se cambia ahí. La segunda regla manda el resto a `index.html` (la SPA resuelve sus rutas).
- Vercel → proyecto → Settings → Environment Variables: `VITE_AUTH_MODE=supabase` y `VITE_ADMIN_SIN_2FA=si`. **Sin**
  `VITE_API_URL`: si existe, la web llama a Render directo y la cookie de sesión no vuelve (sitios distintos). Se leen al
  compilar: cualquier cambio exige Redeploy.
- En la API (Render): `ALLOWED_ORIGINS=https://kiron-plataforma.vercel.app` y `WEB_URL=https://kiron-plataforma.vercel.app`.

## 1. API de pruebas en Render

El repo trae `render.yaml` (Blueprint).

1. En Render: **New → Blueprint** y conecta `HolaAzulClarito/Plataforma`. Para probar antes de mezclar a `main`,
   elige la rama de trabajo en el Blueprint. Crea dos servicios: `kiron-api` (Node) y `kiron-web` (estático, sección 2).
2. Render pide los valores marcados con `sync: false`. Ninguno se escribe en el repositorio:

   | Variable | Valor |
   |---|---|
   | `ALLOWED_ORIGINS` | Origen de la web de pruebas, `https://<kiron-web>.onrender.com` ([FALTA DATO] hasta crearla). Obligatorio también con el rewrite: la API ve su propio dominio y `verificarOrigen` (CSRF) rechaza con 403 un POST que venga de otro origen no listado |
   | `DATABASE_URL` | Pooler en modo transacción (6543) del proyecto **de pruebas**, rol `kiron_api` (sección 3) |
   | `SUPABASE_URL` | `https://<ref>.supabase.co` del proyecto de pruebas |
   | `SUPABASE_SERVICE_ROLE_KEY` | Llave `service_role` o `sb_secret_` de ese mismo proyecto |
   | `LOGIN_HMAC_SECRET` | Secreto nuevo de 32 caracteres o más, generado en el gestor del equipo. No reutilices contraseñas ni llaves, ni el de tu `.env` local |

   El Blueprint ya fija `NODE_ENV=test`, `AUTH_MODE=supabase` y `MARCA=kiron`. Para volver al rol simulado: `AUTH_MODE=demo`
   en la API y `VITE_AUTH_MODE=demo` en la web (con nuevo deploy de la web).
3. Deploy. Comprueba `https://<servicio>.onrender.com/api/health` → `{"ok":true,...}`. Si falta una variable obligatoria,
   la API no arranca y el log dice cuál (sin mostrar valores). Si la base o Supabase Auth rechazan las credenciales, el
   log dice `[db] consulta fallida (código 28P01: ...)` o `[auth] ... (código 401: llave rechazada ...)`.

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
| `NODE_ENV` | `test` (Render es de pruebas: `production` queda para el servidor de Grupo Garvo y con `development` quedaría público `/api/demo/reset` en modo demo) |
| `AUTH_MODE` | `supabase` para la sesión real, con `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y `LOGIN_HMAC_SECRET` en Environment (tabla del paso 2). `demo` para el rol simulado |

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
| `WEB_URL` | No | URL pública de la web, sin barra final. El correo de recuperación regresa a `<WEB_URL>/restablecer` y el de alta de cuenta a `<WEB_URL>/confirmar`. Vacío = primer origen de `ALLOWED_ORIGINS` sin comodín. Debe estar en Redirect URLs de Supabase (sección 3) |
| `DATABASE_URL` | Con `AUTH_MODE=supabase` | Postgres de Supabase con el rol `kiron_api`, pooler en modo transacción (6543). Con valor, el catálogo se lee de la base y una falla responde 503; vacío = datos en memoria |
| `SUPABASE_URL` | Con `AUTH_MODE=supabase` | URL del proyecto. Va junto con la llave service_role |
| `SUPABASE_SERVICE_ROLE_KEY` | Con `AUTH_MODE=supabase` | Secreta: solo en el entorno de la API y en el `.env` local, nunca en el repositorio ni con prefijo `VITE_` |
| `LOGIN_HMAC_SECRET` | Con `AUTH_MODE=supabase` | Secreta, mínimo 32 caracteres: HMAC del correo en `public.intentos_login` (bloqueo de H-002). Si cambia, se reinician los conteos |
| `AUTH_MODE` | No | `demo` (por defecto, rol simulado) o `supabase` (sesión real en cookies, rutas `/api/auth/*`). Con `supabase` la API no arranca sin `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` y `LOGIN_HMAC_SECRET`. `demo` con `NODE_ENV=production` se rechaza |
| `MARCA` | No | `kiron` (por defecto), `petspharma` o `vetspharma` |
| `ADMIN_SIN_2FA` | No | **Solo pruebas.** `si` deja entrar al administrador sin doble factor (decisión del 07/12/2026); por defecto `no`. Con `NODE_ENV=production` la API no arranca. En la web va con `VITE_ADMIN_SIN_2FA=si` (se lee al compilar). En el servidor de Grupo Garvo el doble factor es obligatorio |

Plantilla sin valores en `apps/api/.env.example`. Estrategia de datos de prueba y limpieza: `supabase/README.md`.

En local, `npm run dev:api` y `npm start` cargan `apps/api/.env` si existe (`--env-file-if-exists`, Node 22.9 o superior).
Las variables que ya vienen en el entorno tienen prioridad sobre el archivo.

### Plan gratuito
La instancia se duerme tras un rato sin tráfico y la primera petición tarda en despertar (del orden de un minuto).
Mientras tanto el sitio muestra "Cargando…" y, si vence, el aviso con **Reintentar**. Para demos con cliente, abre
`/api/health` unos minutos antes. Como Render es solo para pruebas, no hace falta un plan de pago.

## 2. Web de pruebas en Render

Hoy la web de pruebas está en Vercel (sección 1). Esta es la alternativa en Render, sin uso por ahora.
El Blueprint la crea como `kiron-web`. Si se crea a mano (**New → Static Site**), en **Settings** y **Redirects/Rewrites**:

| Campo | Modo supabase (sesión real) | Modo demo |
|---|---|---|
| Build Command | `npm ci --include=dev && npm run build -w @kiron/web` | Igual |
| Publish Directory | `apps/web/dist` | Igual |
| `VITE_AUTH_MODE` | `supabase` | `demo` o sin definir |
| `VITE_API_URL` | **Sin definir** (la web llama a `/api` de su mismo origen) | `https://plataforma-voz1.onrender.com` (sin `/api` y sin barra final) |
| Regla 1 (Rewrite) | Source `/api/*` → Destination `https://plataforma-voz1.onrender.com/api/*` | No hace falta |
| Regla 2 (Rewrite) | Source `/*` → Destination `/index.html` (la SPA resuelve sus rutas en el navegador) | Igual |

- El orden de las reglas importa: Render aplica la primera que coincide, así que `/api/*` va antes que `/*`.
- Las variables `VITE_*` se leen al compilar: cualquier cambio exige un nuevo deploy de la web.
- `VITE_AUTH_MODE` de la web y `AUTH_MODE` de la API deben coincidir. Si la web está en `supabase` y la API en `demo`,
  `/api/auth/*` responde 404 y nadie puede entrar. Al revés, la API ignora el rol simulado y `/panel` responde 401.
- En modo demo, sin `VITE_API_URL`, el front pide `/api` a su propio dominio, que no tiene API; eso se muestra como "No
  pudimos cargar esta información" en vez de dejar las secciones en blanco.

### Comprobar la sesión real en Render
1. `https://<kiron-web>.onrender.com/api/health` responde `{"ok":true,...}`: el rewrite llega a la API.
2. Con una cuenta ficticia `.test` del proyecto de pruebas (con su fila en `public.perfiles`), entra desde **Iniciar sesión**.
   En las herramientas del navegador, la cookie `__Host-kiron_sesion` debe ser del dominio de la web, no del de la API.
3. Recargar la página conserva la sesión (la web consulta `GET /api/auth/yo` al cargar). **Salir** la borra.
4. Un perfil incompleto lleva a `/panel/perfil` al entrar.

### Cuentas de prueba: un médico y un administrador

Solo correos ficticios `.test` en el proyecto de pruebas (R-09 y R-10). Las contraseñas se generan en el gestor del
equipo y no se escriben en el repositorio, en tickets ni en chats.

1. En Render: `ADMIN_SIN_2FA=si` en la API y `VITE_ADMIN_SIN_2FA=si` en la web (después, nuevo deploy de la web).
2. Supabase (proyecto de pruebas) → **Authentication → Users → Add user → Create new user**, con **Auto Confirm User**:
   `medico.prueba@kiron.test` y `admin.prueba@kiron.test`, cada una con su contraseña del gestor.
3. **SQL Editor**, para darles perfil en Kirón:

   ```sql
   insert into public.perfiles (cuenta_id, marca, nombre, nivel, perfil_completo, rol)
   select id, 'kiron', 'Médico de Prueba', 'medico_veterinario', true, 'mvz' from auth.users where email = 'medico.prueba@kiron.test'
   union all
   select id, 'kiron', 'Administrador de Prueba', 'otro', true, 'admin' from auth.users where email = 'admin.prueba@kiron.test'
   on conflict (cuenta_id, marca) do nothing;
   ```
4. Comprobar: el médico entra desde **Iniciar sesión** y llega a su panel; el administrador entra desde **Soy del equipo
   Kirón** (aviso amarillo de "Acceso de pruebas sin doble factor") y llega a `/admin`. Un médico en `/admin` ve "No
   tienes permiso".

Pendiente en Supabase Auth para el correo de recuperación: Site URL y Redirect URLs con la URL de la web ([FALTA DATO]).
Mientras no se configuren, el enlace del correo apunta a la Site URL por defecto del proyecto.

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

### Webinars (migración `20261209000000_webinars.sql`)

- Crea `public.webinars` y `public.webinar_registros` (RLS activo; solo `kiron_api` lee y escribe) y el bucket público
  **webinars** de Storage para los flyers (JPG, PNG o WebP, hasta 2 MB). Si el bucket no aparece en **Storage**, la
  migración corrió sin el esquema de Storage: créalo a mano con ese nombre, público, límite de 2 MB y esos tres tipos.
- La API sube y borra flyers con `SUPABASE_SERVICE_ROLE_KEY`; sin ella el alta con flyer responde 503.
- Los webinars se guardan en la base solo con `AUTH_MODE=supabase` y `DATABASE_URL`. En modo demo siguen en memoria.
- Academia, dos secciones: **Próximos** (eventos publicados que no han terminado) y **Anteriores** (webinars concluidos
  con enlace de grabación; solo médicos con sesión, `GET /api/me/grabaciones`). Las grabaciones viejas se dan de alta en el
  admin con el tipo "Grabación de un webinar pasado" y el enlace de YouTube.
- Webinars en Zoom (migración `20261210000000_webinars_zoom.sql`, decisión del 08/12/2026): cada evento lleva la liga de
  su reunión de Zoom, que solo ve el admin y nunca sale en rutas públicas. Los médicos se registran con su cuenta y la liga
  se les manda por correo ([FALTA DATO]: quién la manda, se define en la reunión con Kirón). Cloudflare Stream no se
  conecta; YouTube queda para las grabaciones.
- Constancias de webinar (migración `20261211000000_constancias_webinars.sql`, decisión del 08/12/2026): todo médico
  registrado a un webinar recibe su constancia cuando el webinar concluye, haya entrado a Zoom o no. Se emite la primera
  vez que la persona abre su panel o la página del webinar (folio `KI-AAAA-NNNNNN` de una secuencia) y queda fija.
  `kiron_api` solo lee `public.constancias`; la emisión va por la función `public.emitir_constancias_webinar`.
  Pendiente: constancias de cursos con sesión real (cuando la academia guarde su avance en la base) y plantilla propia
  para las de webinar (hoy usan el diseño por defecto).
- Webinars en Facebook Live (migración `20261212000000_webinars_facebook.sql`, decisión del 09/12/2026): los inscritos
  no entran a Zoom; ven la transmisión en Facebook Live. Como en WordPress, el admin no captura liga por evento: se usa
  la página oficial de Kirón (`FACEBOOK_KIRON` en `packages/shared/src/format.ts`; la API acepta otra liga de
  `facebook.com`, `fb.com` o `fb.watch` si se manda). La liga solo la recibe el médico registrado en
  `GET /api/me/webinars/:slug` (`transmision`) y la ve en la página del webinar; no sale en rutas públicas. La constancia
  se emite desde el día siguiente al webinar a las 8:00 a.m. (hora de la Ciudad de México), igual que en WordPress; la
  migración reemplaza `public.emitir_constancias_webinar` con esa regla. Los webinars de Zoom ya creados siguen
  funcionando. Correo de confirmación con la liga: [FALTA DATO] datos del servicio de correo de Garvo (SMTP o API,
  remitente); las credenciales van en variables de entorno de Render, nunca en el repositorio.

- Descripción de los webinars (migración `20261213000000_webinars_descripcion.sql`, 09/12/2026): columnas opcionales
  `descripcion` y `descripcion_en` (hasta 4000 caracteres). Se capturan en el editor del admin (pestañas Español e
  Inglés) y se muestran en la landing; si falta la versión en inglés, se muestra la de español.
- Grado del ponente libre (migración `20261214000000_webinars_grado_libre.sql`, 09/12/2026): ya no es una lista fija;
  acepta mayúsculas, puntos y espacios (hasta 30 caracteres, por ejemplo `MVZ`, `DRA.` o `MV. MSC.`). La migración
  pasa a mayúsculas los grados existentes (`Dr.` queda como `DR.`).

### Supabase Auth: registro, recuperación de contraseña e inicios de sesión

Sin estos ajustes los correos de alta y de recuperación no llevan a la página de Kirón. Se hacen en cada proyecto (pruebas
y producción).

1. **Authentication → URL Configuration → Redirect URLs:** agrega `<WEB_URL>/restablecer` y `<WEB_URL>/confirmar` de cada
   web (pruebas y producción). Si faltan, Supabase usa su Site URL; la web redirige esos enlaces a su página, pero solo si
   la Site URL es la web.
2. **Authentication → Emails → Reset Password:** el enlace debe llevar el `token_hash`, no `{{ .ConfirmationURL }}`
   (la API canjea el token del lado del servidor con `verifyOtp`). Asunto y texto en español con la marca Kirón:

   ```html
   <h2>Restablece tu contraseña</h2>
   <p>Recibimos una solicitud para restablecer la contraseña de tu cuenta de médico en Laboratorios Kirón.</p>
   <p><a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery">Elegir una contraseña nueva</a></p>
   <p>Si no la pediste, ignora este correo: tu contraseña no cambia.</p>
   ```
3. **Authentication → Providers → Email → Confirm email:** activado. La cuenta nueva no entra hasta abrir el enlace del
   correo. **Authentication → Emails → Confirm signup:** igual que el de recuperación, con `token_hash` y `type=email`:

   ```html
   <h2>Activa tu cuenta</h2>
   <p>Gracias por registrarte en la academia de Laboratorios Kirón.</p>
   <p><a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email">Activar mi cuenta</a></p>
   <p>Si no te registraste, ignora este correo: la cuenta no se activa.</p>
   ```

   La página `/confirmar` pide tocar **Activar mi cuenta** (no activa sola al abrirse: algunos correos revisan los
   enlaces antes que la persona y gastarían el token). Al activar, entra directo a su panel.
4. **Authentication → Emails → SMTP Settings:** servicio de correo propio ([FALTA DATO] proveedor y dominio remitente).
   El correo incluido en Supabase solo envía unos cuantos mensajes por hora y solo a los miembros del equipo del
   proyecto: sin SMTP propio, el registro y la recuperación no le llegan a un médico real.
5. **Authentication → Providers → Email → Minimum password length:** 8 o menos. La plataforma exige al menos 8
   (`PasswordNuevaSchema`); si Supabase pide más, rechazaría contraseñas que la web acepta y el enlace se gastaría.
6. **Authentication → Rate Limits:** todos los inicios de sesión salen de la IP de la API, y cada médico que entra por
   primera vez con su contraseña de WordPress usa dos. Al topar el límite la API responde 429 "Demasiados intentos" con
   `Retry-After` y no lo cuenta contra el médico. Antes del corte: [FALTA DATO] límite actual del proyecto de producción y
   médicos esperados en la primera hora, para dimensionarlo.

## 4. Producción: servidor propio de Grupo Garvo (pendiente)

El entorno definitivo de la API y la web es el servidor de Grupo Garvo. Lo que ya está decidido:

- API: el mismo paquete (`apps/api/dist/server.mjs`) con Node 22.9 o superior y las variables de la sección 1.
- Web: `apps/web/dist` servido como estático, con todas las rutas hacia `index.html`.
- Web y API en el **mismo origen** (`/api` del mismo dominio): `VITE_API_URL` vacío, `VITE_AUTH_MODE=supabase` al compilar
  la web, `AUTH_MODE=supabase` en la API y la sesión de la Etapa 2 viaja en cookies del mismo sitio.
- Las 465 redirecciones 301 de kironmexico.com (H-042) se configuran en el servidor web, no en Vercel (ADR-008).
- Base de datos: Supabase con el rol `kiron_api` (ADR-007).
- El día del corte, kironmexico.com apunta a este servidor.

PENDIENTE hasta confirmación del equipo [FALTA DATO]: sistema operativo, servidor web o proxy inverso, formato de las
redirecciones 301, administrador de procesos, certificados HTTPS, ubicación (la región de Supabase se eligió por cercanía
a Render) y quién lo opera.
