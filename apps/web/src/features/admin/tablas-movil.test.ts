import { describe, expect, it } from "vitest";
import { etiquetarTablas } from "./tablasMovil";

const html = `
<table class="tbl">
  <thead><tr><th><span class="sr">Seleccionar</span></th><th>Nombre</th><th>Correo</th><th><span class="sr">Acciones</span></th></tr></thead>
  <tbody>
    <tr><td class="chk"><input type="checkbox"></td><td>Laura</td><td>laura@x.mx</td><td><button>Editar</button></td></tr>
    <tr><td colspan="4">Sin resultados</td></tr>
  </tbody>
</table>`;

describe("etiquetarTablas (admin en móvil)", () => {
  it("copia el encabezado visible a data-label y deja vacío lo que solo es para lectores de pantalla", () => {
    const root = document.createElement("div");
    root.innerHTML = html;
    etiquetarTablas(root);
    const celdas = Array.from(root.querySelectorAll("tbody tr:first-child td"), (td) => td.getAttribute("data-label"));
    expect(celdas).toEqual(["", "Nombre", "Correo", ""]);
  });

  it("una celda que abarca varias columnas no lleva etiqueta", () => {
    const root = document.createElement("div");
    root.innerHTML = html;
    etiquetarTablas(root);
    expect(root.querySelector("td[colspan]")?.getAttribute("data-label")).toBe("");
  });
});
