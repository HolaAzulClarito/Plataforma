import { describe, expect, it } from "vitest";
import { motivoCorreoInvalido } from "../src/modules/inscripciones/importar";
import { admin, useDemo } from "./helpers";

useDemo();

describe("Validador del listado de inscripción", () => {
  it("explica por qué un correo no es válido", () => {
    expect(motivoCorreoInvalido("")).toBe("Correo vacío");
    expect(motivoCorreoInvalido("sin-arroba")).toBe("Falta el símbolo @");
    expect(motivoCorreoInvalido("a@@b.com")).toBe("Tiene más de un @");
    expect(motivoCorreoInvalido("@gmail.com")).toBe("Falta el texto antes del @");
    expect(motivoCorreoInvalido("ana@")).toContain("Falta el dominio");
    expect(motivoCorreoInvalido("ana@gmail")).toContain("Dominio incompleto");
    expect(motivoCorreoInvalido("ana@gmial.com")).toContain("@gmail.com");
    expect(motivoCorreoInvalido("ana@x.com; luis@x.com")).toContain("más de un correo");
    expect(motivoCorreoInvalido("mailto:ana@correo-ejemplo.mx")).toBeNull();
    expect(motivoCorreoInvalido("Ana.Lopez@Correo-Ejemplo.mx")).toBeNull();
  });

  it("soloValidar no crea cuentas ni inscribe; aplicar sí procesa solo los válidos", async () => {
    const filas = [
      { correo: "valido.uno@correo-ejemplo.mx", nombre: "Valido Uno" },
      { correo: "valido.dos@correo-ejemplo.mx" },
      { correo: "valido.uno@correo-ejemplo.mx" },
      { correo: "malo@gmial.com" },
      { correo: "sin-arroba" },
    ];

    const prev = await admin.post("/inscripciones/importar", { curso: "odontologia", filas, soloValidar: true });
    expect(prev.status).toBe(201);
    expect(prev.body).toMatchObject({ soloValidacion: true, totalFilas: 5, creados: 2, errores: 2, omitidos: 1, correosBienvenida: 0 });
    const motivos = Object.fromEntries(prev.body.detalle.map((d: { fila: number; motivo?: string }) => [d.fila, d.motivo ?? ""]));
    expect(motivos[3]).toContain("fila 1");
    expect(motivos[4]).toContain("@gmail.com");
    expect(motivos[5]).toBe("Falta el símbolo @");
    expect(motivos[2]).toContain("Sin nombre");

    /* Sigue sin existir: al aplicar, los dos válidos se crean como cuentas nuevas. */
    const real = await admin.post("/inscripciones/importar", { curso: "odontologia", filas });
    expect(real.body).toMatchObject({ soloValidacion: false, creados: 2, errores: 2, omitidos: 1 });
  });
});
