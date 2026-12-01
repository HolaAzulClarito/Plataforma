import { describe, expect, it } from "vitest";
import { originMatcher } from "../src/lib/origins";

describe("originMatcher (CORS)", () => {
  const allow = originMatcher(["http://localhost:5173", "https://kiron-*.vercel.app"]);

  it("acepta orígenes exactos", () => {
    expect(allow("http://localhost:5173")).toBe("http://localhost:5173");
  });
  it("acepta previews de Vercel que cumplen el patrón", () => {
    expect(allow("https://kiron-git-main-azul.vercel.app")).toBe("https://kiron-git-main-azul.vercel.app");
  });
  it("rechaza dominios que solo se parecen", () => {
    expect(allow("https://kiron-x.vercel.app.evil.com")).toBeNull();
    expect(allow("https://otro.vercel.app")).toBeNull();
    expect(allow("https://kiron-a.b.vercel.app")).toBeNull();
    expect(allow("http://kiron-x.vercel.app")).toBeNull();
  });
  it("acepta los deploys y ramas del proyecto de Vercel configurado en render.yaml", () => {
    const vercel = originMatcher(["https://kiron-plataforma.vercel.app", "https://kiron-plataforma-*-azul-clarito.vercel.app"]);
    expect(vercel("https://kiron-plataforma-peyx1u9du-azul-clarito.vercel.app")).not.toBeNull();
    expect(vercel("https://kiron-plataforma-git-main-azul-clarito.vercel.app")).not.toBeNull();
    expect(vercel("https://kiron-plataforma.vercel.app")).not.toBeNull();
    expect(vercel("https://kiron-plataforma-x-otro-equipo.vercel.app")).toBeNull();
  });
  it("rechaza un origen vacío", () => {
    expect(allow("")).toBeNull();
  });
});
