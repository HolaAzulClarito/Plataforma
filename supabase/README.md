# Base de datos (Supabase / PostgreSQL)

ADR-007 (persistencia) y ADR-008 (migración de WordPress). Etapa 1: esquema y catálogo; el login real es la Etapa 2.

## Migraciones

Las migraciones SQL de `migrations/` son la **fuente de verdad**. Se aplican con la CLI de Supabase
(`npx supabase link --project-ref <ref>` y `npx supabase db push`) o pegándolas en orden en el SQL Editor.

| Archivo | Contenido |
|---|---|
| `20261201000000_catalogo.sql` | Catálogo y red comercial (fase 1) |
| `20261202000000_marcas.sql` | `public.marcas`: Kirón, Pet's Pharma, Vets Pharma |
| `20261202000100_migracion_legado.sql` | Esquema `legado` del paquete de migración + `legado.mapa_cursos`. Las funciones de contraseñas de WordPress viven en `legado`, no en `public` |
| `20261202000200_perfiles_auth.sql` | `public.perfiles` y `public.intentos_login` (ver abajo) |
| `20261202000300_rol_kiron_api.sql` | Rol `kiron_api` de la API, con permisos mínimos |
| `20261204000000_h024_anonimizacion.sql` | H-024: al borrar una cuenta o perfil se anonimizan los datos personales de `legado`; las constancias se conservan |
| `20261204000100_productos_admin.sql` | ADR-009: productos administrables; `kiron_api` escribe solo en `public.productos` |
| `20261204000200_auth_kiron_api.sql` | Etapa 2: permisos de `kiron_api` para autenticación, hash borrado al migrar, `actualizado_en` automático y `public.limpiar_intentos_login` |
| `20261207000000_constancias_alta_perfil.sql` | Base de la migración: `public.constancias` (`cuenta_id` con `on delete set null`, H-024), lectura de `kiron_api` sobre `legado.constancias_cursos`, columnas de identificación de `legado.cursos` y `legado.constancias_unificadas` (para verificar folios de Tutor), y `legado.alta_perfil` (solo `service_role`) |

Todas las tablas tienen RLS activo. `anon` y `authenticated` no tienen ninguna política ni permiso: no leen ni escriben
nada. Todas las políticas son de `kiron_api` (ver "Rol de la API").

### Perfiles e intentos de login

- **Un perfil por cuenta y marca.** En esta etapa solo se trabaja con Kirón; Pet's Pharma y Vets Pharma se integran después.
- **Rol:** `mvz` o `admin`. Todos los migrados entran como `mvz`; los `admin` se crean a mano. Los roles de WordPress solo
  quedan como referencia en `legado.usuarios.roles_wp`.
- **Nivel:** `medico_veterinario`, `estudiante`, `otro` o `sin_dato` (vacío; se pide al completar el perfil). El texto
  original va en `ocupacion_original`. La normalización vive en `packages/shared/src/perfil.ts` (`normalizarNivel`) y su
  lista de variantes (`VARIANTES_NIVEL`) es provisional hasta confirmar la columna de la exportación.
- **Cédula:** opcional; solo dígitos, hasta 8 (`CEDULA_RE`). No valida que exista en el registro de la SEP.
- **Borrado (H-024):** al borrar la cuenta en Supabase Auth se borran sus perfiles y se anonimizan sus datos de `legado`
  en todas las marcas; al borrar un perfil, solo los de esa marca. Las constancias **nunca** se borran: conservan folio,
  curso, fecha y verificación, con el nombre del titular en `null`; la verificación pública muestra "Titular anonimizado".
  Los exámenes (`intentos_examen`, `respuestas_examen`) conservan solo las claves de calificación (lista blanca): se quitan
  respuestas escritas y `attempt_info`. `legado.anonimizaciones` guarda solo (marca, wp_id). Lo hace la base (triggers),
  sin importar desde dónde se borre la cuenta.
- **Nueva carga (corte final):** el trigger `h024_carga` revisa `legado.anonimizaciones` en cada insert o update de
  `legado`. A esas personas se les omite la contraseña y el resto entra ya sin datos personales; las constancias sí se
  cargan. Funciona con `importar-legado.mjs` tal cual. Límite: un registro a webinar sin `usuario_wp_id` (solo correo)
  no se reconoce.
- **`intentos_login`:** guarda el HMAC-SHA256 del correo con un secreto del servidor (Etapa 2), nunca el correo ni la IP.

## Rol de la API (`kiron_api`)

La API se conecta con `kiron_api`, no con `postgres`. Cada etapa agrega sus permisos en una migración nueva. Hoy:

| Objeto | Permiso |
|---|---|
| Catálogo y `marcas` | Lectura |
| `public.productos` | Lectura y escritura (ADR-009) |
| `public.perfiles` | Lectura; edición solo de `nombre`, `cedula`, `nivel`, `perfil_completo` y `actualizado_en`. Nunca `rol` ni `marca`, ni alta o baja |
| `public.intentos_login` | Lectura y alta. Sin borrado: los intentos viejos se depuran con `public.limpiar_intentos_login(p_dias)` (30 días por defecto) |
| Esquema `legado` | `legado_hashes_por_email` y `legado_marcar_migrado` (borra el hash). Lectura de `constancias_cursos`, de `cursos` solo `marca, wp_id, slug, titulo, estado` (nunca `contenido`) y de la vista `constancias_unificadas`. Nada con contraseñas, correos de usuarios ni exámenes. `alta_perfil`: no |
| `legado.anonimizar_cuenta` (H-024) | Ninguno: solo `service_role` y los triggers |

La migración crea el rol sin contraseña ni login. Para activarlo, una vez por proyecto
(primero en el de pruebas), en el SQL Editor:

```sql
alter role kiron_api with login password '<contraseña generada en el gestor del equipo>';
```

La contraseña no se escribe en el repositorio ni en tickets. La cadena del pooler queda así:
`postgresql://kiron_api.<ref>:<contraseña>@aws-0-us-east-1.pooler.supabase.com:6543/postgres`.

`apps/api/src/db/schema.ts` es un espejo tipado para Drizzle; no genera migraciones. Si cambias una tabla, cambia primero
el SQL y después el espejo. `apps/api/tests/db-esquema.test.ts` falla si no coinciden.

No hay tablas ni columnas de puntos o canjes. El Club MVZ sigue contemplado a futuro, pero no se activa en esta fase: solo
existe en el demo en memoria de la API y nunca se guarda en la base de datos.

## Datos: qué es real y qué es ficticio

| Datos | Origen | Dónde |
|---|---|---|
| Marcas | `20261202000000_marcas.sql` | Pruebas y producción |
| Catálogo (productos, representantes, videos) | `seed.sql`, generado de `apps/api/src/data/real/*.json` con `npm run supabase:seed`. Son datos públicos de kironmexico.com | Pruebas y producción |
| Cuentas, perfiles, legado | Solo ficticios mientras no se cumplan R-09 y R-10 | **Solo en el proyecto de pruebas** |

Reglas para los datos ficticios:

1. Viven solo en el proyecto de Supabase **de pruebas**. Nunca en el de producción.
2. Todos los correos usan el dominio reservado `.test` (RFC 2606: no existe ni recibe correo). El generador del paquete usa `@ejemplo.test`; las pruebas automáticas, `@ficticio.test`.
3. Los datos de ejemplo de la API (`apps/api/src/data/ejemplo/`) no se cargan en ninguna base.
4. Las pruebas automáticas (`npm test`) no usan Supabase: corren las mismas migraciones en Postgres en memoria (PGlite).

Antes de migrar datos reales: `pruebas/limpiar-datos-ficticios.sql` vacía `legado`, `perfiles`, `intentos_login` y las
cuentas con correo `.test`. Conserva marcas y catálogo. Si encuentra una sola cuenta con otro dominio, no borra nada.

## Conexión

- API: `DATABASE_URL` con la cadena del **pooler en modo transacción** (puerto 6543). El cliente usa `prepare: false`.
- Scripts de migración: conexión **directa** (puerto 5432).
- Con `DATABASE_URL` configurada, el catálogo se lee de la base y una falla responde 503 (no cae a los JSON).
  Sin `DATABASE_URL`, la API usa el store en memoria.

## Scripts de migración (`scripts/migracion/`)

Port del paquete `Kiron_Migracion_WordPress_v1_24-11-2026` (plan de migración, sección 2). Se corren desde la raíz con la
conexión **directa** (5432, usuario `postgres`), nunca con el pooler:

```bash
npm run migracion:importar -- <carpeta_exportacion> [marca] [--produccion=<ref>]
npm run migracion:cuentas -- [marca] [--limite=N] [--simular] [--clave-ocupacion=<clave>] [--produccion=<ref>]
```

- **Guarda (`guarda.mjs`):** solo corren contra el proyecto de pruebas (`ltosuaoejbmkqpcerjli`) y solo con correos `.test`.
  El importador revisa los correos de `usuarios.csv`, `privado/password_legado.csv` y `registros_webinar.csv` antes de
  escribir nada. Otro proyecto exige `--produccion=<ref>` igual al ref de la conexión.
- **`crear-cuentas.mjs`:** cuentas confirmadas y sin contraseña (se trae de WordPress en el primer inicio de sesión),
  correo comparado con `lower()`, perfil por `legado.alta_perfil` (nunca `user_metadata`), idempotente (retoma cuentas
  enlazadas sin perfil y enlaza correos que ya tienen cuenta) y omite personas anonimizadas. El nivel sale de
  `normalizarNivel` sobre `campos_registro[--clave-ocupacion]`; sin clave, `sin_dato` ([FALTA DATO] columna de la exportación).
- Ninguno imprime correos, hashes ni cadenas de conexión: solo conteos, `wp_id` y códigos de error.
