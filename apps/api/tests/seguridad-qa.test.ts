/* QA de seguridad del 24/12/2026: límite por IP, reporte de farmacovigilancia acotado y enlaces internos sin "/\".
   Solo valores ficticios. */
import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { esEnlaceBanner } from "@kiron/shared";
import { app } from "../src/app";
import { ipDe, limitePorIp } from "../src/lib/limite";

const IP = "203.0.113.7"; // rango de documentación (RFC 5737)

describe("limitePorIp", () => {
  const armar = (ahora: () => number) => new Hono().use("/x", limitePorIp(3, 60_000, ahora)).post("/x", (c) => c.json({ ok: true }));
  const pedir = (a: Hono, ip?: string) => a.request("/x", { method: "POST", headers: ip ? { "x-forwarded-for": `${ip}, 10.0.0.1` } : {} });

  it("deja pasar hasta el máximo por IP y luego responde 429 con Retry-After", async () => {
    let t = 0;
    const a = armar(() => t);
    for (let i = 0; i < 3; i++) expect((await pedir(a, IP)).status).toBe(200);
    const r = await pedir(a, IP);
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("60");
    /* Otra IP no se ve afectada. */
    expect((await pedir(a, "198.51.100.2")).status).toBe(200);
    /* Pasada la ventana, vuelve a pasar. */
    t = 60_001;
    expect((await pedir(a, IP)).status).toBe(200);
  });

  it("sin encabezado del proxy (pruebas, desarrollo local) no limita", async () => {
    const a = armar(() => 0);
    for (let i = 0; i < 10; i++) expect((await pedir(a)).status).toBe(200);
  });

  it("toma la primera IP del proxy y prefiere la de Vercel", async () => {
    const a = new Hono().get("/", (c) => c.text(ipDe(c) ?? "-"));
    expect(await (await a.request("/", { headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" } })).text()).toBe("203.0.113.9");
    expect(await (await a.request("/", { headers: { "x-vercel-forwarded-for": IP, "x-forwarded-for": "10.0.0.1" } })).text()).toBe(IP);
  });

  it("la app limita la verificación pública de folios por IP", async () => {
    const ip = "203.0.113.50";
    let ultimo = 0;
    for (let i = 0; i < 61; i++) ultimo = (await app.request("/api/constancias/KI-2026-000001", { headers: { "x-forwarded-for": ip } })).status;
    expect(ultimo).toBe(429);
  });
});

describe("Reporte público de farmacovigilancia acotado", () => {
  const base = { correo: "ficticio@example.com", reportante: "Prueba", producto: "Producto", motivo: "Calidad" };
  const enviar = (datos: unknown) =>
    app.request("/api/farmacovigilancia/reportes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...base, datos }) });

  it("acepta un reporte normal", async () => {
    expect((await enviar({ lote: "A1", vias: ["oral"], camposExtra: { x: "y" } })).status).toBe(201);
  });

  it("rechaza datos demasiado largos o con demasiados campos", async () => {
    expect((await enviar({ texto: "x".repeat(50_000) })).status).toBe(400);
    expect((await enviar(Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`c${i}`, "1"])))).status).toBe(400);
  });
});

describe("Enlaces internos sin salir del sitio", () => {
  it("banners: rechaza /\\otro.sitio y //otro.sitio", () => {
    expect(esEnlaceBanner("/academia")).toBe(true);
    expect(esEnlaceBanner("https://kironmexico.com")).toBe(true);
    expect(esEnlaceBanner("/\\evil.example")).toBe(false);
    expect(esEnlaceBanner("//evil.example")).toBe(false);
    expect(esEnlaceBanner("/a\\b")).toBe(false);
  });
});
