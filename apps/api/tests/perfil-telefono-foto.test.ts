/* Teléfono y foto de perfil (20261231000000_perfil_telefono_foto.sql y modules/perfil). Migraciones reales en PGlite; la
   API escribe como kiron_api. Solo datos ficticios: correos .test, teléfonos 55 0000 00xx e imágenes de un pixel. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AUTH_MENSAJES } from "@kiron/shared";
import { setDbForTests } from "../src/lib/db";
import { HttpError } from "../src/lib/http";
import { perfilDeCuenta } from "../src/lib/session";
import { fotoDeSesion, type AlmacenAvatares } from "../src/modules/perfil/avatares";
import { completarPerfil, confirmarNombre, guardarFoto, leerPerfil, quitarFoto } from "../src/modules/perfil/service";
import { createTestDb, fakeAccount, MIGRATIONS_DIR, type TestDb } from "./db/pglite";

/* PNG de 1 × 1 válido (firma real). */
const PNG_1PX =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const NO_IMAGEN = "data:image/png;base64," + Buffer.from("esto no es una imagen").toString("base64");
const MIGRACION = readFileSync(join(MIGRATIONS_DIR, "20261231000000_perfil_telefono_foto.sql"), "utf8");

let t: TestDb;
let ana: string;
let beto: string;
let caro: string;
let dani: string;

const fila = async (cuenta: string) =>
  (await t.pg.query<{ telefono: string | null; foto: string | null }>("select telefono, foto from public.perfiles where cuenta_id = $1", [cuenta])).rows[0];

const legado = (wp: number, cuenta: string | null, telefono: string | null, whatsapp: string | null, foto: string | null) =>
  t.pg.query(
    "insert into legado.usuarios (marca, wp_id, email, telefono, whatsapp, foto_url, cuenta_id) values ('kiron', $1, $2, $3, $4, $5, $6)",
    [wp, `legado${wp}@ficticio.test`, telefono, whatsapp, foto, cuenta],
  );

/* Almacén en memoria con la misma interfaz que el de Supabase Storage. */
const almacenFalso = () => {
  const archivos = new Set<string>();
  const a: AlmacenAvatares & { archivos: Set<string> } = {
    archivos,
    async subir(ruta) {
      archivos.add(ruta);
    },
    async borrar(ruta) {
      archivos.delete(ruta);
    },
    url: (ruta) => `https://storage.ficticio.test/avatares/${ruta}`,
  };
  return a;
};

beforeAll(async () => {
  t = await createTestDb();
  ana = await fakeAccount(t.pg, 1);
  beto = await fakeAccount(t.pg, 2);
  caro = await fakeAccount(t.pg, 3);
  dani = await fakeAccount(t.pg, 4);
  /* Ana: perfil y legado ya ligados antes de la migración (llenado inicial). */
  await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre) values ($1, 'kiron', 'Ana Ficticia')", [ana]);
  await t.pg.query("update public.perfiles set telefono = null, foto = null where cuenta_id = $1", [ana]);
  await legado(101, null, "(55) 0000-0001", null, "https://kiron.ficticio.test/wp-content/uploads/foto.jpg");
  await t.pg.query("update legado.usuarios set cuenta_id = $1 where wp_id = 101", [ana]);
  await t.pg.query("update public.perfiles set telefono = null, foto = null where cuenta_id = $1", [ana]);
  await t.pg.exec(MIGRACION);
}, 60_000);
afterAll(async () => {
  setDbForTests(null);
  await t?.close();
});

describe("migración: datos del export de WordPress", () => {
  it("el llenado inicial copia teléfono normalizado y foto http(s) al perfil existente", async () => {
    expect(await fila(ana)).toEqual({ telefono: "5500000001", foto: "https://kiron.ficticio.test/wp-content/uploads/foto.jpg" });
  });

  it("al crear el perfil de una cuenta ya ligada, toma WhatsApp si no hay teléfono; una foto que no es URL no se copia", async () => {
    await legado(102, beto, "", "55 0000 0002", "abcde");
    await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre) values ($1, 'kiron', 'Beto Ficticio')", [beto]);
    expect(await fila(beto)).toEqual({ telefono: "5500000002", foto: null });
  });

  it("al ligar la cuenta en el primer inicio de sesión, completa el perfil sin pisar lo capturado", async () => {
    await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre, telefono) values ($1, 'kiron', 'Caro Ficticia', '5500000099')", [caro]);
    await legado(103, null, "5500000003", null, "https://kiron.ficticio.test/c.png");
    await t.pg.query("update legado.usuarios set cuenta_id = $1 where wp_id = 103", [caro]);
    expect(await fila(caro)).toEqual({ telefono: "5500000099", foto: "https://kiron.ficticio.test/c.png" });
  });

  it("un teléfono del export que no tiene de 10 a 15 dígitos se descarta", async () => {
    await legado(104, dani, "12345", null, null);
    await t.pg.query("insert into public.perfiles (cuenta_id, marca, nombre) values ($1, 'kiron', 'Dani Ficticio')", [dani]);
    expect((await fila(dani))?.telefono).toBeNull();
  });
});

describe("API de Mi perfil (como kiron_api)", () => {
  beforeAll(async () => {
    await t.pg.exec("set role kiron_api");
    setDbForTests(t.db);
  });

  it("GET devuelve los datos para precargar el formulario", async () => {
    expect(await leerPerfil(ana, "kiron", null)).toEqual({
      nombre: "Ana Ficticia",
      cedula: null,
      nivel: "sin_dato",
      siglas: null,
      telefono: "5500000001",
      foto: "https://kiron.ficticio.test/wp-content/uploads/foto.jpg",
    });
  });

  it("PATCH guarda el teléfono, lo deja igual si no viene y lo borra con null", async () => {
    await completarPerfil(beto, { cedula: null, nivel: "medico_veterinario", telefono: "+525500000022" }, "kiron");
    expect((await fila(beto))?.telefono).toBe("+525500000022");
    await completarPerfil(beto, { cedula: "1234567", nivel: "medico_veterinario" }, "kiron");
    expect((await fila(beto))?.telefono).toBe("+525500000022");
    await completarPerfil(beto, { cedula: null, nivel: "medico_veterinario", telefono: null }, "kiron");
    expect((await fila(beto))?.telefono).toBeNull();
  });

  it("siglas: se guardan, se conservan si no vienen y se borran con null; nivel no cambia si no se manda", async () => {
    await completarPerfil(beto, { cedula: null, siglas: "PMVZ" }, "kiron");
    expect(await leerPerfil(beto, "kiron", null)).toMatchObject({ siglas: "PMVZ", nivel: "medico_veterinario" });
    await completarPerfil(beto, { cedula: null }, "kiron");
    expect((await leerPerfil(beto, "kiron", null)).siglas).toBe("PMVZ");
    await completarPerfil(beto, { cedula: null, siglas: null }, "kiron");
    expect((await leerPerfil(beto, "kiron", null)).siglas).toBeNull();
  });

  it("la sesión avisa qué datos faltan y deja de avisar cuando se capturan", async () => {
    expect((await completarPerfil(beto, { cedula: null, nivel: "medico_veterinario", telefono: null }, "kiron")).pendientes).toEqual(["telefono"]);
    expect((await perfilDeCuenta(beto, "kiron"))?.pendientes).toEqual(["telefono"]);
    const p = await completarPerfil(beto, { cedula: null, nivel: "medico_veterinario", telefono: "+525500000022" }, "kiron");
    expect(p).not.toHaveProperty("pendientes");
    expect(await perfilDeCuenta(beto, "kiron")).not.toHaveProperty("pendientes");
  });

  it("con Storage: sube la foto con una ruta sin datos personales y borra la anterior del bucket", async () => {
    const a = almacenFalso();
    const url1 = await guardarFoto(dani, PNG_1PX, "kiron", a);
    const ruta1 = (await fila(dani))!.foto!;
    expect(ruta1).toMatch(new RegExp(`^kiron/${dani}/foto-[0-9a-f]{12}\\.png$`));
    expect(url1).toBe(`https://storage.ficticio.test/avatares/${ruta1}`);
    await guardarFoto(dani, PNG_1PX, "kiron", a);
    const ruta2 = (await fila(dani))!.foto!;
    expect(ruta2).not.toBe(ruta1);
    expect([...a.archivos]).toEqual([ruta2]);
    expect((await leerPerfil(dani, "kiron", a)).foto).toBe(a.url(ruta2));
    await quitarFoto(dani, "kiron", a);
    expect((await fila(dani))?.foto).toBeNull();
    expect(a.archivos.size).toBe(0);
  });

  it("sin Storage: la foto reducida se guarda en la base como data URL", async () => {
    expect(await guardarFoto(beto, PNG_1PX, "kiron", null)).toBe(PNG_1PX);
    expect((await fila(beto))?.foto).toBe(PNG_1PX);
  });

  it("la sesión manda la URL pública de la foto, no la ruta guardada en el bucket (al guardar el perfil o recargar)", () => {
    const almacen = { url: (r: string) => `https://cdn.test/avatares/${r}` } as unknown as AlmacenAvatares;
    expect(fotoDeSesion("kiron/abc/foto-1.webp", almacen)).toEqual({ foto: "https://cdn.test/avatares/kiron/abc/foto-1.webp" });
    expect(fotoDeSesion("https://kironmexico.com/wp-content/uploads/a.jpg", almacen)).toEqual({ foto: "https://kironmexico.com/wp-content/uploads/a.jpg" });
    expect(fotoDeSesion(PNG_1PX, null)).toEqual({ foto: PNG_1PX });
    expect(fotoDeSesion("kiron/abc/foto-1.webp", null)).toEqual({});
    expect(fotoDeSesion(undefined, almacen)).toEqual({});
  });

  it("la sesión trae la foto para el encabezado y la barra del panel; sin foto, el campo no viaja", async () => {
    expect((await perfilDeCuenta(beto, "kiron"))?.foto).toBe(PNG_1PX);
    await quitarFoto(beto, "kiron", null);
    expect(await perfilDeCuenta(beto, "kiron")).not.toHaveProperty("foto");
    await guardarFoto(beto, PNG_1PX, "kiron", null);
  });

  it("rechaza lo que no es JPG, PNG ni WebP por su firma, aunque diga image/png", async () => {
    await expect(guardarFoto(beto, NO_IMAGEN, "kiron", null)).rejects.toMatchObject({ status: 400, message: AUTH_MENSAJES.fotoInvalida });
  });

  it("una cuenta sin perfil en la marca recibe 401", async () => {
    const otra = "00000000-0000-4000-8000-000000000000";
    await expect(leerPerfil(otra, "kiron", null)).rejects.toBeInstanceOf(HttpError);
    await expect(guardarFoto(otra, PNG_1PX, "kiron", null)).rejects.toMatchObject({ status: 401 });
  });

  it("confirmación de nombre en primer acceso (K-11): alta desde admin permite editar una vez y luego bloquea (K-33)", async () => {
    await t.pg.exec("reset role");
    const eva = await fakeAccount(t.pg, 5);
    const fran = await fakeAccount(t.pg, 6);
    await t.pg.query("update auth.users set email = 'eva@ficticio.test' where id = $1", [eva]);
    await t.pg.query("update auth.users set email = 'fran@ficticio.test' where id = $1", [fran]);
    await t.pg.exec("set role kiron_api");

    const r1 = (await t.pg.query<{ r: string }>("select public.admin_alta_usuario('kiron', 'eva@ficticio.test', 'Eva Excel', null, null) as r")).rows[0]?.r;
    expect(r1).toBe("creado");
    expect((await perfilDeCuenta(eva, "kiron"))?.confirmarNombre).toBe(true);
    expect((await leerPerfil(eva, "kiron", null)).confirmarNombre).toBe(true);

    const confirmada = await confirmarNombre(eva, "  Eva   Martínez  ", "kiron");
    expect(confirmada.nombre).toBe("Eva Martínez");
    expect(confirmada).not.toHaveProperty("confirmarNombre");
    expect(await perfilDeCuenta(eva, "kiron")).not.toHaveProperty("confirmarNombre");
    expect(await leerPerfil(eva, "kiron", null)).not.toHaveProperty("confirmarNombre");
    await expect(confirmarNombre(eva, "Otro Nombre", "kiron")).rejects.toMatchObject({ status: 409, message: AUTH_MENSAJES.nombreYaConfirmado });

    const r2 = (await t.pg.query<{ r: string }>("select public.admin_alta_usuario('kiron', 'fran@ficticio.test', 'Fran Excel', null, null) as r")).rows[0]?.r;
    expect(r2).toBe("creado");
    const editado = await completarPerfil(fran, { nombre: "Francisco López", cedula: null }, "kiron");
    expect(editado.nombre).toBe("Francisco López");
    expect(await perfilDeCuenta(fran, "kiron")).not.toHaveProperty("confirmarNombre");
    const segundo = await completarPerfil(fran, { nombre: "Intento Bloqueado", cedula: null }, "kiron");
    expect(segundo.nombre).toBe("Francisco López");
  });
});
