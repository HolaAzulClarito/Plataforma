/* ADR-010: clases pendientes de grabación, casilla "Visto" y cursos del catálogo editables. */
import { describe, expect, it } from "vitest";
import { admin, call, enrollAndApprove, get, mvz, useDemo } from "./helpers";
import { db } from "../src/store";

useDemo();

const VID = "https://iframe.mediadelivery.net/embed/12345/0f8fad5b-d9cb-469f-a165-70867728950e";

const nuevo = {
  titulo: "Clínica de felinos en vivo",
  tituloEn: "Live feline clinic",
  tipo: "Curso",
  categoria: "Curso independiente",
  instructor: "Ponente de ejemplo",
  nivel: "Intermedio",
  precioRegular: 0,
  precio: 0,
  modulos: [{ nombre: "Sesiones", lecciones: 3 }],
};

/* Curso publicado con 3 clases, todas sin video, y un examen de una pregunta. */
const publishedWithPending = async () => {
  const c = (await admin.post("/editor/cursos", nuevo)).body.curso;
  await admin.patch(`/editor/cursos/${c.id}/examen`, { habilitado: true });
  await admin.post(`/editor/cursos/${c.id}/examen/preguntas`, { tipo: "om" });
  await admin.put(`/editor/cursos/${c.id}/examen/preguntas/0`, { tipo: "om", texto: "¿Cuál es correcta?", opciones: ["A", "B"], correctas: [1] });
  const pub = await admin.post(`/editor/cursos/${c.id}/publicar`);
  expect(pub.status).toBe(200);
  return c as { id: string; slug: string };
};

const pasteVideo = (id: string, li: number) => admin.patch(`/editor/cursos/${id}/modulos/0/lecciones/${li}`, { video: VID, dur: "45:00" });

describe("Clases pendientes de grabación", () => {
  it("el curso se publica con clases sin video y el temario las marca como pendientes", async () => {
    const c = await publishedWithPending();
    const pub = await get(`/api/cursos/${c.slug}`);
    expect(pub.body.temario.map((l: { pendiente: boolean }) => l.pendiente)).toEqual([true, true, true]);
    expect(pub.body.temario[0].duracion).toBe("");
    await pasteVideo(c.id, 0);
    expect((await get(`/api/cursos/${c.slug}`)).body.temario.map((l: { pendiente: boolean }) => l.pendiente)).toEqual([false, true, true]);
  });

  it("una clase con video sí necesita su duración para publicar", async () => {
    const c = (await admin.post("/editor/cursos", nuevo)).body.curso;
    await admin.patch(`/editor/cursos/${c.id}/modulos/0/lecciones/0`, { video: VID });
    await admin.post(`/editor/cursos/${c.id}/examen/preguntas`, { tipo: "vf" });
    await admin.put(`/editor/cursos/${c.id}/examen/preguntas/0`, { tipo: "vf", texto: "¿Sí?", opciones: [], correctas: [0] });
    const p = await admin.post(`/editor/cursos/${c.id}/publicar`);
    expect(p.status).toBe(409);
    expect(p.body.pendientes).toEqual(["Módulo 1 · Lección 1: falta la duración del video"]);
  });

  it("el alumno no puede avanzar ni marcar una clase pendiente; el examen espera todas las grabaciones", async () => {
    const c = await publishedWithPending();
    expect((await enrollAndApprove(c.slug)).body.st).toBe("approved");
    const av = await mvz.post(`/cursos/${c.slug}/lecciones/0/avance`, { pct: 100 });
    expect(av.status).toBe(409);
    expect(av.body.pendiente).toBe(true);
    expect((await mvz.post(`/cursos/${c.slug}/lecciones/0/visto`)).status).toBe(409);

    await pasteVideo(c.id, 0);
    expect((await mvz.post(`/cursos/${c.slug}/lecciones/0/visto`)).body).toMatchObject({ completada: true, nueva: true });
    let p = (await mvz.get(`/cursos/${c.slug}/progreso`)).body;
    expect(p.examen).toMatchObject({ estado: "bloqueado", motivo: "El examen final se abre cuando estén todas las grabaciones y termines todas las lecciones" });

    await pasteVideo(c.id, 1);
    await pasteVideo(c.id, 2);
    await mvz.post(`/cursos/${c.slug}/lecciones/1/visto`);
    p = (await mvz.get(`/cursos/${c.slug}/progreso`)).body;
    expect(p.examen).toMatchObject({ estado: "bloqueado", motivo: "Termina todas las lecciones para presentar el examen final" });
    await mvz.post(`/cursos/${c.slug}/lecciones/2/visto`);
    expect((await mvz.get(`/cursos/${c.slug}/progreso`)).body.examen.estado).toBe("disponible");
  });

  it("la siguiente lección salta las pendientes", async () => {
    const c = await publishedWithPending();
    await enrollAndApprove(c.slug);
    await pasteVideo(c.id, 1);
    expect((await mvz.get(`/cursos/${c.slug}/progreso`)).body.siguiente).toBe(1);
  });
});

describe("Casilla Visto", () => {
  it("completa la lección, suma los puntos una vez y no se desmarca", async () => {
    const r = await mvz.post("/cursos/oftalmologia/lecciones/20/visto");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ completada: true, nueva: true, puntos: 20 });
    expect(r.body.progreso.hechas).toBe(13);
    const otra = await mvz.post("/cursos/oftalmologia/lecciones/20/visto");
    expect(otra.body).toMatchObject({ completada: true, nueva: false, puntos: 0 });
  });

  it("respeta inscripción, desbloqueo por fecha e índice", async () => {
    expect((await mvz.post("/cursos/kiroftal-2/lecciones/0/visto")).status).toBe(403);
    const lock = await mvz.post("/cursos/dermatoendocrino/lecciones/6/visto");
    expect(lock.status).toBe(409);
    expect(lock.body.bloqueadaHasta).toBe("2027-01-08");
    expect((await mvz.post("/cursos/oftalmologia/lecciones/99/visto")).status).toBe(404);
  });

  it("se puede deshabilitar y volver a habilitar desde Ajustes del administrador", async () => {
    const off = await admin.patch("/academia/ajustes", { marcarVisto: false });
    expect(off.status).toBe(200);
    expect(off.body.marcarVisto).toBe(false);
    expect((await get("/api/cursos/oftalmologia")).body.ajustes.marcarVisto).toBe(false);
    const blocked = await mvz.post("/cursos/oftalmologia/lecciones/20/visto");
    expect(blocked.status).toBe(409);

    const on = await admin.patch("/academia/ajustes", { marcarVisto: true });
    expect(on.status).toBe(200);
    expect(on.body.marcarVisto).toBe(true);
    expect((await get("/api/cursos/oftalmologia")).body.ajustes.marcarVisto).toBe(true);
    expect((await mvz.post("/cursos/oftalmologia/lecciones/20/visto")).status).toBe(200);
  });
});

describe("Cursos del catálogo editables", () => {
  it("pasa el curso al editor conservando slug, estado, lecciones, avance e intentos", async () => {
    const antes = (await mvz.get("/cursos/oftalmologia/progreso")).body;
    const intentos = db().intentos.filter((a) => a.s === "oftalmologia").length;
    const r = await admin.post("/editor/desde-catalogo/oftalmologia");
    expect(r.status).toBe(200);
    const e = r.body.curso;
    expect(e).toMatchObject({ slug: "oftalmologia", estado: "publicado", precio: 2999, precioRegular: 4999, tipo: "Diplomado", rating: 4.9, reviews: 131 });
    const lecciones = e.modulos.flatMap((m: { lecciones: unknown[] }) => m.lecciones);
    expect(lecciones).toHaveLength(antes.total);
    expect(e.modulos.map((m: { lecciones: unknown[] }) => m.lecciones.length)).toEqual(antes.modulos.map((m: { from: number; to: number }) => m.to - m.from + 1));
    expect(e.examen.preguntas).toHaveLength(db().examenEjemplo.length);
    expect(r.body.pendientes).toEqual([]);

    /* Ya no está en el catálogo: la lista lo muestra como curso del editor. */
    expect(db().cursos.some((c) => c.slug === "oftalmologia")).toBe(false);
    const row = (await admin.get("/cursos?q=Oftalmolog")).body.items.find((x: { slug: string }) => x.slug === "oftalmologia");
    expect(row).toMatchObject({ key: `n:${e.id}`, nuevo: true, lecciones: antes.total });

    /* El alumno conserva su avance; las lecciones quedan pendientes hasta que se pegue cada video. */
    const despues = (await mvz.get("/cursos/oftalmologia/progreso")).body;
    expect(despues).toMatchObject({ hechas: antes.hechas, total: antes.total });
    expect(despues.lecciones.every((l: { pendiente: boolean }) => l.pendiente)).toBe(true);
    expect(db().intentos.filter((a) => a.s === "oftalmologia")).toHaveLength(intentos);

    /* Una segunda llamada devuelve el mismo curso. */
    expect((await admin.post("/editor/desde-catalogo/oftalmologia")).body.curso.id).toBe(e.id);
  });

  it("conserva el desbloqueo por fecha y el estado del catálogo", async () => {
    await admin.patch("/cursos/dermatoendocrino", { estado: "privado" });
    const e = (await admin.post("/editor/desde-catalogo/dermatoendocrino")).body.curso;
    expect(e.estado).toBe("privado");
    const fechas = e.modulos.flatMap((m: { lecciones: { desbloqueo: string }[] }) => m.lecciones.map((l) => l.desbloqueo));
    expect(fechas.slice(0, 6).every((f: string) => f === "")).toBe(true);
    expect(fechas.slice(6).every((f: string) => f === "2027-01-08")).toBe(true);
  });

  it("el curso de solo examen final se convierte sin pendientes", async () => {
    const r = await admin.post("/editor/desde-catalogo/simposio-parasitologia-cardiologia");
    expect(r.status).toBe(200);
    expect(r.body.curso.modulos).toEqual([{ nombre: "Módulo 1", lecciones: [] }]);
    expect(r.body.pendientes).toEqual([]);
  });

  it("404 con un slug que no existe; solo administración", async () => {
    expect((await admin.post("/editor/desde-catalogo/no-existe")).status).toBe(404);
    expect((await call("POST", "/api/admin/editor/desde-catalogo/oftalmologia", { role: "mvz" })).status).toBe(403);
  });
});
