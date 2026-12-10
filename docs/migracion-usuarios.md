# Migración de usuarios de WordPress

Azul Clarito · 10/12/2026 · Guía interna de ejecución. Complementa `docs/plan-migracion-wordpress.md` (ADR-008).

## Qué hace

Pasa las 22,124 cuentas de la exportación de WordPress del 24/11/2026 a Supabase. Cada médico entra con **la misma contraseña que
tenía en WordPress**. No se descifra ninguna contraseña ni se manda correo masivo:

1. `importar-legado.mjs` carga la exportación al esquema `legado`, incluidos los hashes (`legado.password_legado`).
2. `crear-cuentas.mjs` crea en Supabase Auth una cuenta confirmada **sin contraseña** por persona y su perfil en
   `public.perfiles` con nombre, nivel académico y cédula.
3. En su primer inicio de sesión, la API valida la contraseña contra el hash de WordPress (phpass, bcrypt de WordPress o md5),
   la guarda en Supabase y borra el hash (`apps/api/src/modules/migracion`). Desde ahí entra como cualquier cuenta nueva.

Quien no recuerde su contraseña usa "Olvidé mi contraseña", o el administrador le pone una nueva en Usuarios > Editar (sin
mandar correos; la de WordPress deja de valer).

## Datos de la exportación

| Concepto | Total |
|---|---|
| Usuarios | 22,124 |
| Contraseñas phpass / bcrypt de WordPress / md5 | 20,916 / 1,207 / 1 |
| Con "Nivel Académico" | 4,710 |
| Con cédula capturada / con formato válido (1 a 8 dígitos) | 5,069 / 3,545 |

Nivel académico (campo `Nivel Académico`, `packages/shared/src/perfil.ts`):

| En WordPress | En la plataforma |
|---|---|
| MVZ, Posgrado | Médico veterinario |
| Estudiante MVZ, EMVZ, PMVZ | Estudiante |
| Otro | Otro |
| Vacío | Sin dato (se pide al completar el perfil) |

El texto original queda en `perfiles.ocupacion_original`.

## Antes de correr (personas)

| # | Qué | Quién |
|---|---|---|
| 1 | Elegir el proyecto de Supabase destino. Hoy solo existe el de pruebas (`ltosuaoejbmkqpcerjli`) | Tech lead |
| 2 | Convenio de encargado con Pet's Pharma firmado (R-09) y Supabase fuera del plan gratuito (R-10) | Account Lead |
| 3 | Si el destino es el proyecto de pruebas: quitar el acceso de admin sin doble factor (`ADMIN_SIN_2FA`) en Render antes de cargar datos reales | Tech lead |

## Pasos

Desde la raíz del repositorio. `DATABASE_URL` es la conexión **directa** (puerto 5432, usuario `postgres`), no el pooler.
Las variables van en el entorno de la terminal; nunca en el repositorio.

1. **Migración de esquema.** Aplicar `supabase/migrations/20261216000000_admin_usuarios.sql` (`supabase db push` o el SQL Editor).
2. **Limpieza.** Correr `supabase/pruebas/preparar-migracion-real.sql`. Deja solo `admin.prueba@kiron.test` y
   `medico.prueba@kiron.test`, y borra las demás cuentas ficticias, el esquema `legado` y los intentos de login. Conserva
   marcas, catálogo y webinars. Si ya hay una cuenta real, no borra nada.
3. **Carga de la exportación.**
   ```bash
   npm run migracion:importar -- "<carpeta de la exportación>" kiron --produccion=<ref>
   ```
   Termina con 1 si algún total no cuadra con `conteos.csv`. `redirecciones.csv` trae `/mi-cuenta/` y `/registro/` dos veces
   (como página y como ruta de cuenta): queda la última, la que trae destino, y la conciliación lo indica (465 exportadas,
   463 en base).
4. **Simulación de cuentas.**
   ```bash
   npm run migracion:cuentas -- kiron --simular --produccion=<ref>
   ```
5. **Cuentas.** Mismo comando sin `--simular`. Se puede cortar y volver a correr: retoma donde se quedó.
   No crea cuenta a los registros de bots de WordPress: nombre y apellido de cadenas al azar, sin inscripciones,
   webinars ni constancias y sin correo .mx (4,132 en la exportación del 24/11/2026, registrados en oleadas entre
   agosto y noviembre de 2023). Siguen en `legado.usuarios`; `--incluir-bots` desactiva el filtro.
6. **Revisión.** En el administrador, Usuarios: el total debe ser 22,126 (22,124 + 2 de prueba) y "Contraseña de WordPress
   pendiente" debe mostrar las cuentas migradas. Probar el inicio de sesión con una cuenta de prueba de WordPress que el
   equipo controle. [FALTA DATO] cuenta de WordPress de prueba.

`--produccion=<ref>` es obligatorio con datos reales: la guarda (`scripts/migracion/guarda.mjs`) rechaza correos que no
terminen en `.test` sin esa bandera, y la bandera debe coincidir con el proyecto de la conexión.

## Repetir la migración

`supabase/pruebas/revertir-migracion-usuarios.sql` deja el proyecto como antes de migrar: borra las cuentas con
`app_metadata.origen = 'wordpress'` (y sus perfiles), todo el esquema `legado` y los intentos de login. Conserva las
cuentas de prueba, las altas de la plataforma, el catálogo, los representantes y los webinars. Después se repiten los
pasos 3 a 6 con la exportación nueva. Se usó el 10/12/2026 para esperar una exportación limpia de WordPress.

## Panel de usuarios

`/admin/medicos` (Usuarios en el menú). Con sesión real lee `public.perfiles` y `auth.users` por las funciones
`public.admin_usuarios`, `admin_resumen_usuarios` y `admin_usuario` (la API no lee `auth.users` directamente). Dos píldoras,
Usuarios y Administradores, con búsqueda por nombre, correo o cédula y carga continua. En Editar el equipo corrige nombre,
cédula, nivel, correo y contraseña sin mandar correos, da o quita el rol de administrador y elimina la cuenta.
Nunca se muestran hashes, teléfono ni WhatsApp.

## Pendientes

- Certificados de cursos y constancias de webinars de la exportación: siguen en `legado`; su paso a `public.constancias`
  depende de las decisiones abiertas (duplicados, diseños clásicos y posición del nombre).
- La verificación de cédulas del panel sigue con datos de ejemplo y solo se muestra en demo.
