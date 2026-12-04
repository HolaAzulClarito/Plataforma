-- Perfiles de cuenta e intentos de inicio de sesión (ADR-008; fase 4 de ADR-007). Etapa 1: solo esquema, sin datos.
-- RLS activo y sin políticas; sin permisos para anon ni authenticated. Solo el servidor lee y escribe.

-- Un perfil por cuenta de Supabase Auth y por marca: la misma persona puede tener cuenta en Kirón, Pet's Pharma
-- y Vets Pharma con datos y rol propios en cada una. El rol vive aquí (no en user_metadata, que el usuario puede editar).
--   rol: mvz o admin. Todos los usuarios migrados entran como mvz; los admin los crea el equipo a mano.
--        Los roles de WordPress (subscriber, customer, administrator...) quedan solo como referencia en legado.usuarios.roles_wp.
--   nivel: normalizado (packages/shared/src/perfil.ts, normalizarNivel). sin_dato = vacío; se pide al completar el perfil.
--   ocupacion_original: el texto tal como se capturó en WordPress, para auditar y ajustar la normalización.
--   cedula: cédula profesional de la SEP, solo dígitos (hasta 8). Opcional: puede estar en trámite.
-- Al borrar la cuenta se borran sus perfiles (cancelación de datos, LFPDPPP). Los datos de legado se anonimizan y las
-- constancias se conservan con su folio (H-024, 20261204000000_h024_anonimizacion.sql).
create table if not exists public.perfiles (
  cuenta_id           uuid        not null references auth.users (id) on delete cascade,
  marca               text        not null references public.marcas (id),
  -- Nulo permitido: 6,190 cuentas de WordPress no tienen nombre capturado; se piden al completar el perfil.
  nombre              text,
  cedula              text        check (cedula ~ '^[0-9]{1,8}$'),
  nivel               text        not null default 'sin_dato'
                                  check (nivel in ('medico_veterinario', 'estudiante', 'otro', 'sin_dato')),
  ocupacion_original  text,
  perfil_completo     boolean     not null default false,
  rol                 text        not null default 'mvz' check (rol in ('mvz', 'admin')),
  creado_en           timestamptz not null default now(),
  actualizado_en      timestamptz not null default now(),
  primary key (cuenta_id, marca)
);
create index if not exists perfiles_marca_rol_idx on public.perfiles (marca, rol);

-- Intentos de inicio de sesión para el bloqueo de H-002 (el número de intentos y la ventana se definen en la Etapa 2).
-- No guarda el correo ni la IP: solo el HMAC-SHA256 (hex) del correo normalizado, con un secreto que vive solo en el
-- servidor. Sin el secreto, el hash no se puede comparar contra una lista de correos.
create table if not exists public.intentos_login (
  id           bigint      generated always as identity primary key,
  marca        text        not null references public.marcas (id),
  correo_hash  text        not null check (correo_hash ~ '^[a-f0-9]{64}$'),
  exitoso      boolean     not null,
  creado_en    timestamptz not null default now()
);
create index if not exists intentos_login_busqueda_idx on public.intentos_login (marca, correo_hash, creado_en desc);

alter table public.perfiles       enable row level security;
alter table public.intentos_login enable row level security;
revoke all on public.perfiles, public.intentos_login from public, anon, authenticated;
