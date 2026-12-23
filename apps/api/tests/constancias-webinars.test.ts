import { describe, expect, it } from "vitest";
import { admin, get, mvz, useDemo } from "./helpers";
import { shortName } from "../src/modules/constancias/service";
import { setClock } from "../src/lib/clock";

useDemo();

describe("Constancias", () => {
  it("verificación pública de folio con nombre abreviado", async () => {
    const r = await get("/api/constancias/KI-2026-001234");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ folio: "KI-2026-001234", tipo: "diplomado", fecha: "12/09/2026", titular: "L. Méndez" });
    expect(r.text).not.toContain("Laura");
  });

  it("titular anonimizado (H-024): sin nombre devuelve null, no una cadena vacía", () => {
    expect(shortName("Dra. Laura Méndez")).toBe("L. Méndez");
    expect(shortName("Laura")).toBe("Laura");
    for (const vacio of [null, undefined, "", "   ", "Dra. "]) expect(shortName(vacio)).toBeNull();
  });

  it("acepta minúsculas y espacios; folio inexistente 404; formato inválido 400", async () => {
    expect((await get("/api/constancias/ki-2026-001290")).status).toBe(200);
    expect((await get("/api/constancias/KI-2026-999999")).status).toBe(404);
    expect((await get("/api/constancias/KI-26-1")).status).toBe(400);
  });

  it("el médico ve sus constancias y el documento para imprimir", async () => {
    const l = await mvz.get("/constancias");
    expect(l.body.map((c: { folio: string }) => c.folio).sort()).toEqual(["KI-2026-001234", "KI-2026-001388"]);
    const d = await mvz.get("/constancias/KI-2026-001234");
    expect(d.body.datos).toMatchObject({ nombre: "Laura Méndez", folio: "KI-2026-001234" });
    expect(d.body.plantilla.id).toBe("c1");
  });

  it("no puede ver el documento de la constancia de otra persona", async () => {
    expect((await mvz.get("/constancias/KI-2026-001290")).status).toBe(404);
  });
});

describe("Webinars", () => {
  it("lista pública con el próximo webinar y detalle", async () => {
    const l = await get("/api/webinars");
    expect(l.body[0]).toMatchObject({ slug: "proximo", inicio: "2026-12-15T20:00:00-06:00", fecha: "15/12/2026", hora: "20:00" });
    expect((await get("/api/webinars/proximo")).body.startsAt).toBeTruthy();
    expect((await get("/api/webinars/no-existe")).status).toBe(404);
  });

  it("registro idempotente y asistencia con +50 puntos y constancia una sola vez", async () => {
    expect((await mvz.post("/webinars/proximo/registro")).body).toMatchObject({ registrado: true, asistio: false });
    expect((await mvz.post("/webinars/proximo/registro")).status).toBe(200);
    const a = await mvz.post("/webinars/proximo/asistencia");
    expect(a.body).toMatchObject({ asistio: true, puntos: 50 });
    expect(a.body.constancia.tipo).toBe("webinar");
    const b = await mvz.post("/webinars/proximo/asistencia");
    expect(b.body.puntos).toBe(0);
    expect((await mvz.get("/puntos")).body.saldo).toBe(1290);
    const h = (await admin.get("/webinars")).body.historial[0];
    expect(h.asistentes).toBe(1);
    expect((await admin.get("/webinars/proximo/asistentes")).body).toEqual(["Dra. Laura Méndez"]);
  });

  const nuevo = {
    titulo: "Dermatitis atópica canina",
    tituloEn: "Canine atopic dermatitis",
    grado: "MVZ",
    ponente: "Ponente de ejemplo",
    fecha: "2027-01-20",
    hora: "20:00",
    duracion: 90,
    umbral: 45,
    slug: "dermatitis-atopica",
    modo: "cloudflare",
    publicado: true,
  };

  it("admin crea un webinar con datos para el ponente", async () => {
    const r = await admin.post("/webinars", nuevo);
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ slug: "dermatitis-atopica", inicio: "2027-01-20T20:00:00-06:00", servidor: expect.stringContaining("rtmps://") });
    expect(r.body.clave).toMatch(/^ejemplo-/);
    const pub = await get("/api/webinars/dermatitis-atopica");
    expect(pub.status).toBe(200);
    expect(pub.text).not.toContain(r.body.clave);
    expect((await mvz.post("/webinars/dermatitis-atopica/registro")).body.registrado).toBe(true);
  });

  it("valida fecha futura, umbral, dirección repetida y enlace de YouTube", async () => {
    expect((await admin.post("/webinars", { ...nuevo, fecha: "2026-01-01" })).status).toBe(400);
    expect((await admin.post("/webinars", { ...nuevo, umbral: 100 })).status).toBe(400);
    /* "proximo" es un slug reservado: ahora es error de validación (400), antes 409 (dictamen QA, hallazgo 8). */
    expect((await admin.post("/webinars", { ...nuevo, slug: "proximo" })).status).toBe(400);
    expect((await admin.post("/webinars", { ...nuevo, slug: "ejemplo-2026-11-12" })).status).toBe(409);
    expect((await admin.post("/webinars", { ...nuevo, modo: "youtube", youtube: "https://example.com" })).status).toBe(400);
    expect((await admin.post("/webinars", { ...nuevo, flyer: "data:image/gif;base64,R0lGOD" })).status).toBe(400);
    const yt = await admin.post("/webinars", { ...nuevo, slug: "con-youtube", modo: "youtube", youtube: "https://youtu.be/7cYE999nfe8" });
    expect(yt.status).toBe(201);
    expect((await mvz.get("/webinars/con-youtube")).body.youtube).toBe("https://youtu.be/7cYE999nfe8");
  });

  it("asistentes del historial de ejemplo por slug estable (no por título)", async () => {
    const h = (await admin.get("/webinars")).body.historial;
    expect(h.map((x: { slug: string }) => x.slug)).toEqual(["proximo", "ejemplo-2026-11-12", "ejemplo-2026-10-22"]);
    const a = await admin.get("/webinars/ejemplo-2026-11-12/asistentes");
    expect(a.status).toBe(200);
    expect(a.body).toContain("MVZ Paola Ruiz");
    /* Buscar por título ya no funciona. */
    expect((await admin.get(`/webinars/${encodeURIComponent("Webinar anterior · ejemplo 1")}/asistentes`)).status).not.toBe(200);
    expect((await admin.get("/webinars/no-existe/asistentes")).status).toBe(404);
  });

  it("GET /api/webinars/proximo sigue devolviendo NextWebinar (excepción del contrato)", async () => {
    const n = await get("/api/webinars/proximo");
    expect(n.body).toHaveProperty("startsAt");
    expect(n.body).not.toHaveProperty("slug");
    expect((await get("/api/webinars")).body[0].slug).toBe("proximo");
  });

  it("un webinar en borrador no es público", async () => {
    await admin.post("/webinars", { ...nuevo, slug: "borrador", publicado: false });
    expect((await get("/api/webinars/borrador")).status).toBe(404);
    expect((await admin.get("/webinars")).body.nuevos).toHaveLength(1);
  });
  it("la lista del admin trae estado, registrados, la dirección de la landing y si Cloudflare está disponible", async () => {
    await admin.post("/webinars", nuevo);
    await mvz.post("/webinars/dermatitis-atopica/registro");
    const l = (await admin.get("/webinars")).body;
    expect(l).toMatchObject({ cloudflare: true, landingBase: "http://localhost:5173/webinar/" });
    expect(l.nuevos[0]).toMatchObject({ estado: "programado", registrados: 1, asistentes: 0, landing: "http://localhost:5173/webinar/dermatitis-atopica" });
    expect((await admin.get("/webinars/dermatitis-atopica/registrados")).body).toHaveLength(1);
  });

  it("subtítulo en los dos idiomas o en ninguno; grabación solo con enlace de YouTube; flyer validado por su firma", async () => {
    expect((await admin.post("/webinars", { ...nuevo, subtitulo: "Solo en español" })).status).toBe(400);
    expect((await admin.post("/webinars", { ...nuevo, grabacion: "https://example.com/video" })).status).toBe(400);
    const gifComoPng = "data:image/png;base64," + Buffer.from("GIF89a-no-es-png").toString("base64");
    expect((await admin.post("/webinars", { ...nuevo, flyer: gifComoPng })).status).toBe(400);
    expect((await admin.post("/webinars", { ...nuevo, subtitulo: "Casos", subtituloEn: "Cases" })).status).toBe(201);
  });

  it("editar, publicar o despublicar y borrar (solo sin registrados)", async () => {
    await admin.post("/webinars", nuevo);
    const e = await admin.put("/webinars/dermatitis-atopica", { ...nuevo, titulo: "Dermatitis atópica en perros", slug: "dermatitis" });
    expect(e.status).toBe(200);
    expect(e.body).toMatchObject({ titulo: "Dermatitis atópica en perros", slug: "dermatitis" });
    expect((await get("/api/webinars/dermatitis-atopica")).status).toBe(404);
    expect((await admin.patch("/webinars/dermatitis/publicado", { publicado: false })).body.estado).toBe("borrador");
    expect((await get("/api/webinars/dermatitis")).status).toBe(404);
    await admin.patch("/webinars/dermatitis/publicado", { publicado: true });
    await mvz.post("/webinars/dermatitis/registro");
    expect((await admin.put("/webinars/dermatitis", { ...nuevo, slug: "otra" })).status).toBe(409);
    expect((await admin.del("/webinars/dermatitis")).status).toBe(409);
    await admin.post("/webinars", { ...nuevo, slug: "sin-registros" });
    expect((await admin.del("/webinars/sin-registros")).status).toBe(204);
    expect((await admin.del("/webinars/no-existe")).status).toBe(404);
    expect((await admin.put("/webinars/no-existe", nuevo)).status).toBe(404);
  });
  it("modo zoom: la liga es obligatoria y válida, y no sale en las rutas públicas", async () => {
    const zoom = { ...nuevo, modo: "zoom", youtube: "" };
    expect((await admin.post("/webinars", zoom)).status).toBe(400);
    expect((await admin.post("/webinars", { ...zoom, zoom: "https://meet.example.com/j/1" })).status).toBe(400);
    const r = await admin.post("/webinars", { ...zoom, zoom: "https://zoom.us/j/81234567890" });
    expect(r.status).toBe(201);
    expect(r.body.zoom).toBe("https://zoom.us/j/81234567890");
    for (const ruta of ["/api/webinars", "/api/webinars/dermatitis-atopica"]) expect((await get(ruta)).text).not.toContain("zoom.us");
    expect((await mvz.post("/webinars/dermatitis-atopica/registro")).text).not.toContain("zoom.us");
  });

  it("modo facebook: sin liga usa la página oficial de Kirón; una liga ajena se rechaza; el registrado la recibe", async () => {
    const fb = { ...nuevo, modo: "facebook", youtube: "" };
    expect((await admin.post("/webinars", { ...fb, facebook: "https://example.com/live" })).status).toBe(400);
    expect((await admin.post("/webinars", fb)).status).toBe(201);
    expect((await get("/api/webinars/dermatitis-atopica")).text).not.toContain("facebook.com");
    expect((await mvz.get("/webinars/dermatitis-atopica")).body.transmision).toBeNull();
    expect((await mvz.post("/webinars/dermatitis-atopica/registro")).body.transmision).toBe("https://www.facebook.com/kiron.laboratoriosoficial/");
  });

  it("grabaciones: cualquiera con sesión (médico o admin); alta de un webinar pasado con su video", async () => {
    expect((await get("/api/me/grabaciones")).status).toBe(401);
    expect((await mvz.get("/grabaciones")).body).toEqual([]);
    const pasado = { ...nuevo, tipo: "grabacion", slug: "otitis", fecha: "2025-10-15", youtube: "", grabacion: "https://youtu.be/zyxwvutsrqp" };
    expect((await admin.post("/webinars", { ...pasado, grabacion: "" })).status).toBe(400);
    expect((await admin.post("/webinars", pasado)).status).toBe(201);
    expect((await mvz.get("/grabaciones")).body).toMatchObject([{ slug: "otitis", video: "zyxwvutsrqp" }]);
    expect((await admin.get("/grabaciones")).body).toMatchObject([{ slug: "otitis", video: "zyxwvutsrqp" }]);
    expect((await get("/api/admin/grabaciones")).status).toBe(401);
  });
  it("registro tardío (23/12/2026): la constancia se libera al ver el 85 % de la grabación a velocidad normal, sin puntos", async () => {
    const pasado = { ...nuevo, tipo: "grabacion", slug: "otitis", fecha: "2025-10-15", youtube: "", grabacion: "https://youtu.be/zyxwvutsrqp" };
    expect((await admin.post("/webinars", pasado)).status).toBe(201);
    expect((await mvz.get("/webinars/otitis")).body).toMatchObject({ registrado: false, constancia: null });
    /* Entrar a "la transmisión" de un webinar concluido no da de alta un registro (no sería tardío). */
    expect((await mvz.post("/webinars/otitis/transmision")).status).toBe(200);
    expect((await mvz.get("/webinars/otitis")).body.registrado).toBe(false);
    /* Sin registro no se mide. */
    expect((await mvz.post("/webinars/otitis/vista", { tramos: [[0, 20]], duracion: 3600 })).status).toBe(409);
    const saldo = (await mvz.get("/puntos")).body.saldo;
    const r = await mvz.post("/webinars/otitis/registro");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ registrado: true, tardio: true, puntos: 0, constancia: null, vista: null });
    let t = Date.parse("2026-12-23T18:00:00Z");
    setClock(() => new Date(t));
    try {
      /* La duración no puede ser menor a un tercio de la programada (90 min). */
      expect((await mvz.post("/webinars/otitis/vista", { tramos: [[0, 20]], duracion: 600 })).status).toBe(400);
      expect((await mvz.post("/webinars/otitis/vista", { tramos: [[0, 20]], duracion: 3600 })).body.vista).toEqual({
        segundos: 20,
        duracion: 3600,
        porcentaje: 0,
        suficiente: false,
      });
      /* Adelantar o mandar todo de golpe no cuenta: antes de 10 s se ignora, después solo cuenta el tiempo real. */
      t += 5_000;
      expect((await mvz.post("/webinars/otitis/vista", { tramos: [[0, 3600]], duracion: 3600 })).body.vista.segundos).toBe(20);
      t += 25_000;
      expect((await mvz.post("/webinars/otitis/vista", { tramos: [[0, 3600]], duracion: 3600 })).body.vista.segundos).toBe(55);
      /* Viendo a velocidad normal: 110 s cada 110 s hasta el 85 % (3060 s). */
      let st = (await mvz.get("/webinars/otitis")).body;
      while (st.vista.segundos < 3060) {
        expect(st.constancia).toBeNull();
        t += 110_000;
        st = (await mvz.post("/webinars/otitis/vista", { tramos: [[0, st.vista.segundos + 110]], duracion: 3600 })).body;
      }
      expect(st.vista.suficiente).toBe(true);
      expect(st.vista.porcentaje).toBeGreaterThanOrEqual(85);
      expect(st.constancia).toMatchObject({ tipo: "webinar", ref: "otitis" });
      const folio = st.constancia.folio;
      expect((await mvz.post("/webinars/otitis/registro")).body.constancia.folio).toBe(folio);
      expect((await mvz.get("/constancias")).body.map((c: { folio: string }) => c.folio)).toContain(folio);
      expect((await mvz.get("/puntos")).body.saldo).toBe(saldo);
    } finally {
      setClock(null);
    }
  });

  it("registro tardío: sin grabación el registro está cerrado", async () => {
    const pasado = { ...nuevo, tipo: "grabacion", slug: "otitis", fecha: "2025-10-15", youtube: "", grabacion: "https://youtu.be/zyxwvutsrqp" };
    expect((await admin.post("/webinars", pasado)).status).toBe(201);
    expect((await admin.put("/webinars/otitis", { ...pasado, tipo: "evento", modo: "zoom", zoom: "https://zoom.us/j/123456789", grabacion: "" })).status).toBe(200);
    const r = await mvz.post("/webinars/otitis/registro");
    expect(r.status).toBe(409);
    expect((await mvz.get("/webinars/otitis")).body.registrado).toBe(false);
  });
});
