/* Esquema de Drizzle: espejo TIPADO de supabase/migrations para que la API consulte con tipos.
   La fuente de verdad son las migraciones SQL (ADR-007, aplicadas con la CLI de Supabase). Este archivo no genera
   ni aplica migraciones: si cambias una tabla, cambia primero el SQL y luego este espejo.
   tests/db-esquema.test.ts compara ambos para detectar diferencias.
   Solo se reflejan las tablas que la API usa o usará en la Etapa 2; el resto del esquema legado lo leen los scripts. */
import { bigint, boolean, check, date, doublePrecision, integer, jsonb, pgSchema, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { NIVELES_ACADEMICOS, type Role } from "@kiron/shared";

/* ---------- Catálogo (20261201000000_catalogo.sql) ---------- */
export const categorias = pgTable("categorias", {
  nombre: text("nombre").primaryKey(),
  orden: integer("orden").notNull().default(0),
});

export const productos = pgTable("productos", {
  slug: text("slug").primaryKey(),
  nombre: text("nombre").notNull(),
  /* Nula = sin categoría (20261231000600). */
  categoria: text("categoria").references(() => categorias.nombre, { onUpdate: "cascade" }),
  imagen: text("imagen").notNull(),
  esNuevo: boolean("es_nuevo").notNull().default(false),
  destacado: boolean("destacado").notNull().default(false),
  activo: text("activo"),
  forma: text("forma"),
  especies: text("especies").array(),
  presentacion: text("presentacion"),
  via: text("via"),
  registro: text("registro"),
  descripcion: text("descripcion"),
  indicaciones: text("indicaciones").array(),
  relacionados: text("relacionados").array(),
  orden: integer("orden").notNull().default(0),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
  actualizadoEn: timestamp("actualizado_en", { withTimezone: true }).notNull().defaultNow(),
  /* Administración de productos (20261204000100_productos_admin.sql, ADR-009). */
  descripcionCorta: text("descripcion_corta"),
  imagenes: text("imagenes").array().notNull().default(sql`'{}'::text[]`),
  categoriasExtra: text("categorias_extra").array().notNull().default(sql`'{}'::text[]`),
  inventario: text("inventario", { enum: ["in_stock", "out_of_stock", "on_backorder"] }).notNull().default("in_stock"),
  existencias: integer("existencias"),
  sku: text("sku"),
  estado: text("estado", { enum: ["published", "draft"] }).notNull().default("published"),
  publicadoEn: timestamp("publicado_en", { withTimezone: true }),
});

export const paises = pgTable("paises", {
  nombre: text("nombre").primaryKey(),
  estado: text("estado", { enum: ["activo", "proximamente"] }).notNull(),
  orden: integer("orden").notNull().default(0),
});

export const zonasRepresentacion = pgTable("zonas_representacion", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  zona: text("zona").notNull().unique(),
  estados: text("estados").notNull(),
  orden: integer("orden").notNull().default(0),
});

export const representantes = pgTable("representantes", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  /* Nulo = representante nacional. */
  zonaId: integer("zona_id").references(() => zonasRepresentacion.id, { onDelete: "cascade" }),
  nombre: text("nombre").notNull(),
  puesto: text("puesto").notNull(),
  usuario: text("usuario").notNull(),
  telefono: text("telefono").notNull(),
  orden: integer("orden").notNull().default(0),
});

export const videos = pgTable("videos", {
  youtubeId: text("youtube_id").primaryKey(),
  titulo: text("titulo").notNull(),
  etiqueta: text("etiqueta"),
  orden: integer("orden").notNull().default(0),
});

/* ---------- Marcas (20261202000000_marcas.sql) ---------- */
export const marcas = pgTable("marcas", {
  id: text("id", { enum: ["kiron", "petspharma", "vetspharma"] }).primaryKey(),
  nombre: text("nombre").notNull(),
  dominio: text("dominio"),
});

/* ---------- Perfiles e intentos de login (20261202000200_perfiles_auth.sql) ---------- */
/* auth.users es de Supabase: aquí solo se declara la llave para las referencias. */
const auth = pgSchema("auth");
export const authUsers = auth.table("users", { id: uuid("id").primaryKey() });

/* Dos roles en la plataforma. Los migrados entran como mvz; los admin se crean a mano. */
export const ROLES_PERFIL = ["mvz", "admin"] as const satisfies readonly Role[];

export const perfiles = pgTable(
  "perfiles",
  {
    cuentaId: uuid("cuenta_id")
      .notNull()
      .references(() => authUsers.id, { onDelete: "cascade" }),
    marca: text("marca", { enum: ["kiron", "petspharma", "vetspharma"] })
      .notNull()
      .references(() => marcas.id),
    nombre: text("nombre"),
    /* Cédula profesional: solo dígitos, hasta 8 (CEDULA_RE de @kiron/shared). Opcional. */
    cedula: text("cedula"),
    nivel: text("nivel", { enum: NIVELES_ACADEMICOS }).notNull().default("sin_dato"),
    /* Texto capturado originalmente en WordPress (normalizarNivel de @kiron/shared). */
    ocupacionOriginal: text("ocupacion_original"),
    /* Siglas del nivel académico que escribe la persona (20261231000400). Opcional. */
    siglas: text("siglas"),
    perfilCompleto: boolean("perfil_completo").notNull().default(false),
    /* false en cuentas creadas por el administrador o importación (K-09): permite confirmar/corregir el nombre una vez (K-11). */
    nombreConfirmado: boolean("nombre_confirmado").notNull().default(true),
    rol: text("rol", { enum: ROLES_PERFIL }).notNull().default("mvz"),
    /* Solo dígitos con "+" opcional, 10 a 15 (TelefonoSchema de @kiron/shared). Opcional (20261231000000). */
    telefono: text("telefono"),
    /* Ruta en el bucket "avatares", URL absoluta (cuentas migradas) o data URL pequeño sin Storage. Opcional. */
    foto: text("foto"),
    /* Cuándo aceptó el aviso de privacidad al registrarse desde la plataforma (LFPDPPP). Nulo en cuentas migradas. */
    privacidadAceptadaEn: timestamp("privacidad_aceptada_en", { withTimezone: true }),
    creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp("actualizado_en", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.cuentaId, t.marca] }), check("perfiles_rol_check", sql`${t.rol} in ('mvz', 'admin')`)],
);

export const intentosLogin = pgTable("intentos_login", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  marca: text("marca", { enum: ["kiron", "petspharma", "vetspharma"] })
    .notNull()
    .references(() => marcas.id),
  /* SHA-256 en hex del correo normalizado. Nunca el correo. */
  correoHash: text("correo_hash").notNull(),
  exitoso: boolean("exitoso").notNull(),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- Constancias (20261207000000_constancias_alta_perfil.sql; ADR-007 fase 3) ---------- */
/* Registro propio de la constancia. cuenta_id con ON DELETE SET NULL (H-024): la constancia sobrevive a la cuenta. */
export const constancias = pgTable("constancias", {
  folio: text("folio").primaryKey(),
  cuentaId: uuid("cuenta_id").references(() => authUsers.id, { onDelete: "set null" }),
  /* 20261211000000: null = migrada sin marca asignada. */
  marca: text("marca"),
  tipo: text("tipo", { enum: ["curso", "diplomado", "webinar"] }).notNull(),
  ref: text("ref").notNull(),
  titulo: text("titulo").notNull(),
  fecha: date("fecha").notNull(),
  origen: text("origen", { enum: ["migrada", "academia", "webinar"] }).notNull(),
  plantilla: text("plantilla"),
  folioOriginal: text("folio_original"),
  creadaEn: timestamp("creada_en", { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- Legado (20261202000100_migracion_legado.sql) ---------- */
export const legado = pgSchema("legado");

export const mapaCursos = legado.table(
  "mapa_cursos",
  {
    marca: text("marca", { enum: ["kiron", "petspharma", "vetspharma"] })
      .notNull()
      .references(() => marcas.id),
    cursoWpId: bigint("curso_wp_id", { mode: "number" }).notNull(),
    slug: text("slug").notNull(),
  },
  (t) => [primaryKey({ columns: [t.marca, t.cursoWpId] })],
);

/* ---------- Cursos completos (20261216000000_cursos.sql) ---------- */
export const academiaCursos = pgTable("academia_cursos", {
  id: text("id").primaryKey(),
  marca: text("marca", { enum: ["kiron", "petspharma", "vetspharma"] })
    .notNull()
    .references(() => marcas.id),
  wpId: bigint("wp_id", { mode: "number" }),
  slug: text("slug").notNull(),
  titulo: text("titulo").notNull(),
  tituloEn: text("titulo_en").notNull().default(""),
  tipo: text("tipo", { enum: ["Curso", "Diplomado"] }).notNull(),
  categoria: text("categoria").notNull(),
  instructor: text("instructor").notNull().default(""),
  nivel: text("nivel").notNull().default(""),
  precioRegular: integer("precio_regular").notNull().default(0),
  precio: integer("precio").notNull().default(0),
  estado: text("estado", { enum: ["publicado", "borrador", "programado", "privado", "papelera"] }).notNull(),
  fecha: text("fecha").notNull(),
  fechaProg: text("fecha_prog").notNull().default(""),
  /* Fecha de baja/cierre global del curso (20261231001100_cursos_fecha_baja.sql). */
  fechaBaja: text("fecha_baja").notNull().default(""),
  descripcion: text("descripcion").notNull().default(""),
  portada: text("portada"),
  modulos: jsonb("modulos").notNull().default([]),
  examen: jsonb("examen").notNull(),
  rating: doublePrecision("rating").notNull().default(0),
  reviews: integer("reviews").notNull().default(0),
  tone: text("tone").notNull().default("a"),
  /* Diseño de las constancias nuevas del curso (20261224000000_admin_constancias.sql). */
  plantillaConstancia: text("plantilla_constancia"),
  /* Plantilla vertical opcional (20261226000000_constancia_vertical.sql). */
  plantillaConstanciaVertical: text("plantilla_constancia_vertical"),
  /* Orden manual en Academia y administrador (20261231000000_cursos_orden.sql). */
  orden: integer("orden").notNull().default(0),
  creadoEn: timestamp("creado_en", { withTimezone: true }).notNull().defaultNow(),
  actualizadoEn: timestamp("actualizado_en", { withTimezone: true }).notNull().defaultNow(),
});
