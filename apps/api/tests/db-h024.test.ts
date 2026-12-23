/* H-024: borrar una cuenta o un perfil borra los datos personales, pero nunca las constancias.
   El folio, el curso o webinar y la fecha se conservan; el titular queda anonimizado. Solo datos ficticios. */
import { afterEach, describe, expect, it } from "vitest";
import { createTestDb, fakeAccount, type TestDb } from "./db/pglite";

let t: TestDb | undefined;
afterEach(async () => {
  await t?.close();
  t = undefined;
});

const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await t!.pg.query<T>(sql, params)).rows;

/* Filas de examen como las exporta Tutor, con campos libres ficticios. */
const intento = (n: number) => ({ attempt_id: String(8000 + n), user_id: String(n), quiz_id: "4001", earned_marks: "8", result: "pass", attempt_info: { nota: "Texto libre ficticio" } });
const respuesta = (n: number) => ({ attempt_answer_id: String(9000 + n), user_id: String(n), question_id: "5001", achieved_mark: "1", is_correct: "1", given_answer: "Respuesta abierta ficticia" });
/* Lo que debe quedar tras anonimizar: sin attempt_info ni given_answer. */
const limpios = (n: number) => {
  const i: Record<string, unknown> = intento(n);
  const r: Record<string, unknown> = respuesta(n);
  delete i.attempt_info;
  delete r.given_answer;
  return { intentoLimpio: i, respuestaLimpia: r };
};
const examenes = (n: number) =>
  q<{ i: Record<string, unknown>; r: Record<string, unknown> }>(
    "select i.datos as i, r.datos as r from legado.intentos_examen i join legado.respuestas_examen r on r.marca = i.marca and r.user_id = i.user_id where i.user_id = $1 order by i.marca",
    [n],
  );

/* Persona ficticia con cuenta, perfil y datos de WordPress en una marca. */
const persona = async (n: number, marca: string, cuenta?: string) => {
  const id = cuenta ?? (await fakeAccount(t!.pg, n));
  const correo = `persona${n}@ficticio.test`;
  await q("insert into public.perfiles (cuenta_id, marca, nombre, cedula) values ($1, $2, $3, '1234567')", [id, marca, `Persona Ficticia ${n}`]);
  await q(
    "insert into legado.usuarios (marca, wp_id, email, nombre, apellidos, telefono, ciudad, cuenta_id) values ($1, $2, $3, 'Persona', 'Ficticia', '5500000000', 'Ciudad', $4)",
    [marca, n, correo, id],
  );
  await q("insert into legado.password_legado (marca, wp_id, email, formato, hash) values ($1, $2, $3, 'phpass', '$P$ficticio')", [marca, n, correo]);
  await q("insert into legado.constancias_cursos (marca, folio, usuario_wp_id, curso_wp_id, emitida_en, nombre_titular) values ($1, $2, $3, 777, '2025-01-15T12:00:00Z', 'Persona Ficticia')", [
    marca,
    `f0000000000000${String(n).padStart(2, "0")}`,
    n,
  ]);
  await q(
    "insert into legado.registros_webinar (marca, wp_id, webinar_wp_id, usuario_wp_id, email, nombre, apellidos, telefono, tiene_constancia_hoy) values ($1, $2, 888, $3, $4, 'Persona', 'Ficticia', '5500000000', true)",
    [marca, n, n, correo],
  );
  await q("insert into legado.calificaciones_curso (marca, wp_id, usuario_wp_id, curso_wp_id, estrellas, comentario) values ($1, $2, $3, 777, 5, 'Comentario ficticio')", [marca, n, n]);
  await q("insert into legado.intentos_examen (marca, attempt_id, user_id, datos) values ($1, $2, $3, $4)", [marca, 8000 + n, n, JSON.stringify(intento(n))]);
  await q("insert into legado.respuestas_examen (marca, attempt_answer_id, user_id, datos) values ($1, $2, $3, $4)", [marca, 9000 + n, n, JSON.stringify(respuesta(n))]);
  return { id, correo };
};

const preparar = async () => {
  t = await createTestDb();
  for (const marca of ["kiron", "petspharma"]) {
    await q("insert into legado.cursos (marca, wp_id, titulo, contenido) values ($1, 777, 'Curso ficticio', '{}')", [marca]);
    await q("insert into legado.webinars (marca, wp_id, titulo, inicio) values ($1, 888, 'Webinar ficticio', '2025-02-01T18:00:00Z')", [marca]);
  }
};

const constancias = (n: number) =>
  q<{ marca: string; origen: string; folio_original: string | null; titulo: string; nombre_titular: string | null }>(
    "select marca, origen, folio_original, titulo, nombre_titular from legado.constancias_unificadas where usuario_wp_id = $1 order by marca, origen",
    [n],
  );

describe("H-024: borrar la cuenta", () => {
  it("borra los datos personales y conserva las constancias con su folio", async () => {
    await preparar();
    const a = await persona(1, "kiron");
    await persona(1, "petspharma", a.id); // misma persona en otra marca
    const antes = await constancias(1);
    expect(antes).toHaveLength(4);

    await q("delete from auth.users where id = $1", [a.id]);

    expect(await q("select * from public.perfiles where cuenta_id = $1", [a.id])).toEqual([]);
    const usuarios = await q<{ email: string; nombre: string | null; telefono: string | null; ciudad: string | null; cuenta_id: string | null }>(
      "select email, nombre, telefono, ciudad, cuenta_id from legado.usuarios where wp_id = 1 order by marca",
    );
    expect(usuarios).toEqual([
      { email: "anonimizado-kiron-1@anonimo.invalid", nombre: null, telefono: null, ciudad: null, cuenta_id: null },
      { email: "anonimizado-petspharma-1@anonimo.invalid", nombre: null, telefono: null, ciudad: null, cuenta_id: null },
    ]);
    expect(await q("select * from legado.password_legado where wp_id = 1")).toEqual([]);
    expect(await q("select * from legado.legado_hashes_por_email($1)", [a.correo])).toEqual([]);
    expect(await q("select email, nombre, telefono from legado.registros_webinar where usuario_wp_id = 1 and (email is not null or nombre is not null or telefono is not null)")).toEqual([]);
    expect(await q("select comentario from legado.calificaciones_curso where usuario_wp_id = 1 and comentario is not null")).toEqual([]);

    /* Las constancias siguen: mismo folio, curso, fecha y origen; solo el titular queda vacío. */
    const despues = await constancias(1);
    expect(despues).toEqual(antes.map((c) => ({ ...c, nombre_titular: null })));
    const [c] = await q<{ folio: string; curso_wp_id: string; emitida_en: Date }>("select folio, curso_wp_id, emitida_en from legado.constancias_cursos where marca = 'kiron' and usuario_wp_id = 1");
    expect(c!.folio).toBe("f000000000000001");
    expect(Number(c!.curso_wp_id)).toBe(777);
    expect(new Date(c!.emitida_en).toISOString()).toBe("2025-01-15T12:00:00.000Z");
    expect(await q("select count(*)::int as n from legado.registros_webinar where usuario_wp_id = 1 and tiene_constancia_hoy")).toEqual([{ n: 2 }]);

    /* Exámenes: se quitan los campos libres; puntajes y resultado se conservan. */
    const { intentoLimpio, respuestaLimpia } = limpios(1);
    expect(await examenes(1)).toEqual([
      { i: intentoLimpio, r: respuestaLimpia },
      { i: intentoLimpio, r: respuestaLimpia },
    ]);

    /* Lápida para que una nueva carga no reviva los datos. */
    expect(await q("select marca, wp_id::int from legado.anonimizaciones order by marca")).toEqual([
      { marca: "kiron", wp_id: 1 },
      { marca: "petspharma", wp_id: 1 },
    ]);
  }, 60_000);

  it("no toca a otras personas", async () => {
    await preparar();
    const a = await persona(1, "kiron");
    const b = await persona(2, "kiron");
    await q("delete from auth.users where id = $1", [a.id]);
    expect(await q("select email, nombre from legado.usuarios where wp_id = 2")).toEqual([{ email: b.correo, nombre: "Persona" }]);
    expect(await q("select nombre_titular from legado.constancias_cursos where usuario_wp_id = 2")).toEqual([{ nombre_titular: "Persona Ficticia" }]);
    expect(await q("select count(*)::int as n from legado.password_legado where wp_id = 2")).toEqual([{ n: 1 }]);
    expect(await q("select count(*)::int as n from public.perfiles where cuenta_id = $1", [b.id])).toEqual([{ n: 1 }]);
    expect(await examenes(2)).toEqual([{ i: intento(2), r: respuesta(2) }]);
  }, 60_000);
});

describe("H-024: nueva carga de la exportación (corte final)", () => {
  it("omite la contraseña y carga sin datos personales a quien está en legado.anonimizaciones", async () => {
    await preparar();
    const a = await persona(1, "kiron");
    await persona(2, "kiron");
    await q("delete from auth.users where id = $1", [a.id]);

    /* Como importar-legado.mjs: upsert de usuarios, contraseña, y borrar + insertar el resto. */
    await q(
      `insert into legado.usuarios (marca, wp_id, email, nombre, telefono) values ('kiron', 1, 'persona1@ficticio.test', 'Persona', '5500000000')
       on conflict (marca, wp_id) do update set email = excluded.email, nombre = excluded.nombre, telefono = excluded.telefono`,
    );
    await q("insert into legado.password_legado (marca, wp_id, email, formato, hash) values ('kiron', 1, 'persona1@ficticio.test', 'phpass', '$P$ficticio')");
    for (const tabla of ["constancias_cursos", "registros_webinar", "calificaciones_curso", "intentos_examen", "respuestas_examen"]) {
      await q(`delete from legado.${tabla} where marca = 'kiron'`);
    }
    for (const n of [1, 2]) {
      await q("insert into legado.constancias_cursos (marca, folio, usuario_wp_id, curso_wp_id, nombre_titular) values ('kiron', $1, $2, 777, 'Persona Ficticia')", [`f00000000000000${n}`, n]);
      await q("insert into legado.registros_webinar (marca, wp_id, webinar_wp_id, usuario_wp_id, email, nombre, tiene_constancia_hoy) values ('kiron', $1, 888, $1, $2, 'Persona', true)", [n, `persona${n}@ficticio.test`]);
      await q("insert into legado.calificaciones_curso (marca, wp_id, usuario_wp_id, estrellas, comentario) values ('kiron', $1, $1, 5, 'Comentario ficticio')", [n]);
      await q("insert into legado.intentos_examen (marca, attempt_id, user_id, datos) values ('kiron', $1, $2, $3)", [8000 + n, n, JSON.stringify(intento(n))]);
      await q("insert into legado.respuestas_examen (marca, attempt_answer_id, user_id, datos) values ('kiron', $1, $2, $3)", [9000 + n, n, JSON.stringify(respuesta(n))]);
    }

    expect(await q("select email, nombre, telefono from legado.usuarios where marca = 'kiron' and wp_id = 1")).toEqual([
      { email: "anonimizado-kiron-1@anonimo.invalid", nombre: null, telefono: null },
    ]);
    expect(await q("select wp_id::int from legado.password_legado where marca = 'kiron' order by 1")).toEqual([{ wp_id: 2 }]);
    /* La constancia se vuelve a cargar (folio intacto), sin el nombre del titular. */
    expect(await q("select folio, usuario_wp_id::int as u, nombre_titular from legado.constancias_cursos where marca = 'kiron' order by 2")).toEqual([
      { folio: "f000000000000001", u: 1, nombre_titular: null },
      { folio: "f000000000000002", u: 2, nombre_titular: "Persona Ficticia" },
    ]);
    expect(await q("select usuario_wp_id::int as u, email, nombre, tiene_constancia_hoy from legado.registros_webinar where marca = 'kiron' order by 1")).toEqual([
      { u: 1, email: null, nombre: null, tiene_constancia_hoy: true },
      { u: 2, email: "persona2@ficticio.test", nombre: "Persona", tiene_constancia_hoy: true },
    ]);
    expect(await q("select usuario_wp_id::int as u, comentario from legado.calificaciones_curso where marca = 'kiron' order by 1")).toEqual([
      { u: 1, comentario: null },
      { u: 2, comentario: "Comentario ficticio" },
    ]);
    const { intentoLimpio, respuestaLimpia } = limpios(1);
    expect(await examenes(1)).toEqual([{ i: intentoLimpio, r: respuestaLimpia }]);
    expect(await examenes(2)).toEqual([{ i: intento(2), r: respuesta(2) }]);
  }, 60_000);
});

describe("H-024: borrar un perfil", () => {
  it("anonimiza solo esa marca; la cuenta y el perfil de la otra marca siguen", async () => {
    await preparar();
    const a = await persona(1, "kiron");
    await persona(1, "petspharma", a.id);
    await q("delete from public.perfiles where cuenta_id = $1 and marca = 'kiron'", [a.id]);

    expect(await q("select count(*)::int as n from auth.users where id = $1", [a.id])).toEqual([{ n: 1 }]);
    const u = await q<{ marca: string; nombre: string | null }>("select marca, nombre from legado.usuarios where wp_id = 1 order by marca");
    expect(u).toEqual([
      { marca: "kiron", nombre: null },
      { marca: "petspharma", nombre: "Persona" },
    ]);
    const cons = await constancias(1);
    expect(cons.filter((c) => c.marca === "kiron").every((c) => c.nombre_titular === null)).toBe(true);
    expect(cons.filter((c) => c.marca === "kiron")).toHaveLength(2);
    expect(cons.filter((c) => c.marca === "petspharma").every((c) => c.nombre_titular !== null)).toBe(true);
  }, 60_000);
});

describe("H-024: estructura", () => {
  it("ninguna llave hacia auth.users borra en cascada, salvo perfiles, la academia y el avance de las grabaciones de la persona", async () => {
    t = await createTestDb();
    const fks = await q<{ tabla: string; accion: string }>(
      `select conrelid::regclass::text as tabla, confdeltype::text as accion from pg_constraint
        where contype = 'f' and confrelid = 'auth.users'::regclass order by 1`,
    );
    expect(fks).toEqual([
      { tabla: "academia_registros", accion: "c" }, // cascade: avance, intentos y puntos de la persona (ADR-012); la constancia se conserva
      { tabla: "constancias", accion: "n" }, // set null: la constancia sobrevive a la cuenta (20261207000000)
      { tabla: "legado.usuarios", accion: "n" }, // set null
      { tabla: "perfiles", accion: "c" }, // cascade: datos personales del perfil
      { tabla: "webinar_registros", accion: "n" }, // set null: se conserva el conteo de registrados (20261209000000)
      { tabla: "webinar_vistas", accion: "c" }, // cascade: avance de la grabación de la persona (20261231001300)
    ]);
    /* Las constancias no tienen llaves que puedan borrarlas en cascada. */
    for (const tabla of ["legado.constancias_cursos", "public.constancias"]) {
      const enCascada = await q("select conname from pg_constraint where contype = 'f' and confdeltype = 'c' and conrelid = $1::regclass", [tabla]);
      expect(enCascada, tabla).toEqual([]);
    }
  }, 60_000);

  it("solo service_role ejecuta la anonimización", async () => {
    t = await createTestDb();
    for (const rol of ["anon", "authenticated", "kiron_api"]) {
      const [r] = await q<{ ok: boolean }>("select has_function_privilege($1, 'legado.anonimizar_cuenta(uuid, text)', 'execute') as ok", [rol]);
      expect(r!.ok, rol).toBe(false);
      for (const fn of ["legado.tr_h024_carga()", "legado.datos_examen_sin_personales(text, jsonb)"]) {
        const [x] = await q<{ ok: boolean }>("select has_function_privilege($1, $2, 'execute') as ok", [rol, fn]);
        expect(x!.ok, `${rol} ${fn}`).toBe(false);
      }
    }
    const [r] = await q<{ ok: boolean }>("select has_function_privilege('service_role', 'legado.anonimizar_cuenta(uuid, text)', 'execute') as ok");
    expect(r!.ok).toBe(true);
  }, 60_000);
});
