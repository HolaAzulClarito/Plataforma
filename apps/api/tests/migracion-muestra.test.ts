/* Muestra ficticia de migración (scripts/migracion/generar-muestra-ficticia.mjs): hashes compatibles con WordPress, la
   carpeta destino siempre fuera del repositorio, y la prueba de punta a punta en PGlite (carga de usuarios y contraseñas,
   anonimización, crear-cuentas y migrarPasswordLegado) contra el resultado esperado de cada caso. Solo datos .test. */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "csv-parse/sync";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearCuentas, repositorio, type AdminCrear } from "../../../scripts/migracion/crear-cuentas.mjs";
import {
  ARCHIVO_CONTRASENAS,
  CASOS,
  generarMuestra,
  hashBcrypt,
  hashMd5,
  hashPhpass,
  hashWpBcrypt,
  MIN_USUARIOS,
  RAIZ_REPO,
  validarDestino,
  type CasoMuestra,
} from "../../../scripts/migracion/generar-muestra-ficticia.mjs";
import { revisarExportacion } from "../../../scripts/migracion/importar-legado.mjs";
import { setDbForTests } from "../src/lib/db";
import { formatoDeHash, verificarPasswordWordPress } from "../src/modules/migracion/password-wordpress";
import { migrarPasswordLegado, type AdminAuth } from "../src/modules/migracion/service";
import { createTestDb, type TestDb } from "./db/pglite";

type Fila = Record<string, string>;
const leer = (dir: string, archivo: string): Fila[] => parse(readFileSync(join(dir, archivo), "utf8"), { columns: true, bom: true }) as Fila[];

let dir: string;
let raiz: string;
let r: ReturnType<typeof generarMuestra>;
beforeAll(() => {
  raiz = mkdtempSync(join(tmpdir(), "kiron-muestra-"));
  dir = join(raiz, "muestra");
  r = generarMuestra({ destino: dir, usuarios: 20 });
}, 60_000);
afterAll(() => rmSync(raiz, { recursive: true, force: true }));

describe("hashes con los algoritmos de WordPress", () => {
  it("phpass reproduce vectores reales de phpass (Openwall) y de WordPress", () => {
    expect(hashPhpass("test12345", "IQRaTwmf", 11)).toBe("$P$9IQRaTwmfeRo7ud9Fh4E2PdI0S3r.L0");
    expect(hashPhpass("Prueba-Kiron-2026!", "EuioMpZJ", 13)).toBe("$P$BEuioMpZJyGcXiZYAroS1tJo3.oiXx0");
  });

  it("cada formato lo reconoce y lo verifica el módulo de la API", async () => {
    const pw = "Clave-Ficticia-123";
    const hashes = { phpass: hashPhpass(pw), wp_bcrypt: hashWpBcrypt(pw, 4), bcrypt: hashBcrypt(pw, 4), md5: hashMd5(pw) };
    for (const [formato, hash] of Object.entries(hashes)) {
      expect(formatoDeHash(hash), formato).toBe(formato);
      expect(await verificarPasswordWordPress(pw, hash), formato).toBe(true);
      expect(await verificarPasswordWordPress(pw + "x", hash), `${formato} con otra contraseña`).toBe(false);
    }
    expect(hashes.bcrypt.startsWith("$2y$")).toBe(true);
    expect(hashes.wp_bcrypt.startsWith("$wp$2y$")).toBe(true);
  });
});

describe("carpeta destino", () => {
  it("se niega a escribir dentro del repositorio (contraseñas en claro)", () => {
    expect(() => validarDestino(RAIZ_REPO)).toThrow(/dentro del repositorio/);
    expect(() => validarDestino(join(RAIZ_REPO, "muestra-ficticia"))).toThrow(/dentro del repositorio/);
    expect(() => validarDestino(join(RAIZ_REPO, "apps", "api", "tmp"))).toThrow(/dentro del repositorio/);
    expect(() => validarDestino(undefined)).toThrow(/Uso/);
  });

  it("no pisa una carpeta ajena con contenido; sí regenera una muestra anterior", () => {
    const ajena = join(raiz, "ajena");
    mkdirSync(ajena);
    writeFileSync(join(ajena, "algo.txt"), "x");
    expect(() => validarDestino(ajena)).toThrow(/no está vacía/);
    expect(validarDestino(dir)).toBe(dir);
  });
});

describe("contenido de la muestra", () => {
  it("todos los casos especiales y el mínimo de usuarios", () => {
    expect(r.usuarios).toBe(20);
    expect(r.casos.map((c) => c.caso).slice(0, MIN_USUARIOS)).toEqual(CASOS.map((c) => c.caso));
    expect(r.casos.some((c) => c.email !== c.email.toLowerCase())).toBe(true);
  });

  it("pasa la revisión del importador en modo pruebas: solo correos .test", async () => {
    await expect(revisarExportacion(dir, "pruebas")).resolves.toBeUndefined();
  });

  it("los conteos cuadran con los archivos", () => {
    const conteos = Object.fromEntries(leer(dir, "conteos.csv").map((f) => [f.entidad, f.filas_exportadas]));
    /* La muestra trae una cuenta sin hash (caso sin_hash): declara su propio conteo de contraseñas. */
    expect(Number(conteos.passwords)).toBe(leer(dir, join("privado", "password_legado.csv")).length);
    expect(Number(conteos.passwords)).toBe(Number(conteos.usuarios) - 1);
    for (const ent of ["usuarios", "inscripciones", "avance_lecciones", "intentos_examen", "respuestas_examen", "constancias_cursos", "registros_webinar"]) {
      expect(Number(conteos[ent]), ent).toBe(leer(dir, `${ent}.csv`).length);
    }
  });

  it("constancias de curso con folio de Tutor y registros de webinar con y sin constancia, uno sin usuario", () => {
    const cons = leer(dir, "constancias_cursos.csv");
    expect(cons.length).toBeGreaterThan(0);
    for (const c of cons) expect(c.folio).toMatch(/^[a-f0-9]{16}$/);
    const regs = leer(dir, "registros_webinar.csv");
    expect(regs.some((x) => x.tiene_constancia_hoy === "si")).toBe(true);
    expect(regs.some((x) => x.tiene_constancia_hoy === "no")).toBe(true);
    expect(regs.some((x) => x.usuario_wp_id === "")).toBe(true);
  });

  it("las contraseñas en claro solo están en privado/contrasenas-de-prueba.csv; casos.json no las trae", () => {
    expect(existsSync(join(dir, ARCHIVO_CONTRASENAS))).toBe(true);
    const casos = readFileSync(join(dir, "casos.json"), "utf8");
    expect(casos).not.toMatch(/"contrasena"\s*:/);
    const claras = leer(dir, ARCHIVO_CONTRASENAS);
    for (const c of claras) expect(casos).not.toContain(c.contrasena!);
    expect(readFileSync(join(dir, "usuarios.csv"), "utf8")).not.toContain(claras[0]!.contrasena!);
  });

  it("cada corrida genera contraseñas distintas (nunca fijas en el código)", () => {
    const otra = generarMuestra({ destino: join(raiz, "otra"), usuarios: MIN_USUARIOS });
    const a = leer(dir, ARCHIVO_CONTRASENAS).slice(0, MIN_USUARIOS).map((f) => f.contrasena);
    const b = leer(otra.destino, ARCHIVO_CONTRASENAS).map((f) => f.contrasena);
    expect(a.filter((x, i) => x === b[i])).toEqual([]);
  });
});

/* ---------- De punta a punta en PGlite ---------- */

describe("de punta a punta: carga, anonimización, crear-cuentas e inicio de sesión con la contraseña de WordPress", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
    setDbForTests(t.db);
  }, 60_000);
  afterAll(async () => {
    setDbForTests(undefined);
    await t?.close();
  });

  it("cada caso responde lo esperado y las contraseñas migradas borran su hash", async () => {
    const q = (sql: string, params: unknown[] = []) => t.pg.query(sql, params);
    /* Carga como importar-legado.mjs: correo en minúsculas, campos_registro como JSON. */
    for (const u of leer(dir, "usuarios.csv")) {
      await q("insert into legado.usuarios (marca, wp_id, email, nombre, apellidos, roles_wp, campos_registro) values ('kiron', $1, $2, $3, $4, $5, $6)", [
        Number(u.wp_id), u.email!.trim().toLowerCase(), u.nombre || null, u.apellidos || null, u.roles_wp || null, u.campos_registro_json || null,
      ]);
    }
    for (const p of leer(dir, join("privado", "password_legado.csv"))) {
      await q("insert into legado.password_legado (marca, wp_id, email, formato, hash) values ('kiron', $1, $2, $3, $4)", [Number(p.wp_id), p.email!.trim().toLowerCase(), p.formato, p.hash]);
    }
    await t.pg.exec(readFileSync(join(dir, "anonimizar-caso.sql"), "utf8"));

    /* Supabase Auth simulado: alta de cuentas y política de contraseñas (mínimo 6, el valor por defecto de Supabase). */
    const admin: AdminCrear = {
      async createUser(a) {
        const res = await q("insert into auth.users (email) values ($1) returning id", [a.email]);
        return { data: { user: { id: (res.rows[0] as { id: string }).id } }, error: null };
      },
    };
    const cuentas = await crearCuentas({ db: repositorio(async (texto, params) => (await q(texto, params)).rows as Record<string, unknown>[]), admin, modo: "pruebas", claveOcupacion: "ocupacion", concurrencia: 1, log: () => {}, logError: () => {} });
    expect(cuentas.errores).toBe(0);
    expect(cuentas.creadas).toBe(r.usuarios - 1); // todos menos el anonimizado

    const politica: AdminAuth = { async updateUserById(_id, { password }) { return password.length < 6 ? { error: { status: 422, code: "weak_password" } } : { error: null }; } };
    const claras = leer(dir, ARCHIVO_CONTRASENAS);
    const casos = JSON.parse(readFileSync(join(dir, "casos.json"), "utf8")) as CasoMuestra[];
    for (const c of casos) {
      const pw = claras.find((x) => Number(x.wp_id) === c.wp_id)!.contrasena!;
      /* El médico escribe su correo como sea: la API lo normaliza. */
      const res = await migrarPasswordLegado(c.email, pw, "kiron", politica);
      expect(res.estado, `${c.caso} (wp_id ${c.wp_id})`).toBe(c.resultado_esperado);
    }

    const pendientes = await q("select wp_id::int as wp from legado.password_legado where migrado_en is null order by 1");
    const esperadas = casos.filter((c) => c.resultado_esperado !== "migrada" && c.caso !== "sin_hash" && c.caso !== "anonimizar").map((c) => ({ wp: c.wp_id }));
    expect(pendientes.rows).toEqual(esperadas);
    expect((await q("select count(*)::int as n from legado.password_legado where migrado_en is not null and hash is not null")).rows).toEqual([{ n: 0 }]);

    /* Perfiles: el administrador de WordPress entra como mvz; el anonimizado no tiene cuenta ni perfil. */
    const roles = await q("select distinct rol from public.perfiles");
    expect(roles.rows).toEqual([{ rol: "mvz" }]);
    const anon = casos.find((c) => c.caso === "anonimizar")!;
    expect((await q("select cuenta_id from legado.usuarios where wp_id = $1", [anon.wp_id])).rows).toEqual([{ cuenta_id: null }]);
  }, 120_000);
});
