import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DescEditor, parseDescBlocks, serializeDescBlocks } from "./DescEditor";

describe("DescEditor (bloques visuales del curso)", () => {
  it("convierte HTML existente con imágenes y texto en bloques visuales y vuelve a serializar limpio", () => {
    const html = `<h1 style="text-align: center;"><img src="https://example.supabase.co/storage/v1/object/public/cursos/descripciones/01.webp" alt="Bloque 1" /></h1>
<p>Temario completo del diplomado.</p>
<img src="https://example.supabase.co/storage/v1/object/public/cursos/descripciones/02.webp" alt="" />`;

    const blocks = parseDescBlocks(html);
    expect(blocks).toHaveLength(3);
    expect(blocks[0]).toMatchObject({ type: "image", src: "https://example.supabase.co/storage/v1/object/public/cursos/descripciones/01.webp", alt: "Bloque 1" });
    expect(blocks[1]).toMatchObject({ type: "text", text: "Temario completo del diplomado." });
    expect(blocks[2]).toMatchObject({ type: "image", src: "https://example.supabase.co/storage/v1/object/public/cursos/descripciones/02.webp", alt: "" });

    expect(serializeDescBlocks(blocks)).toBe(
      `<img src="https://example.supabase.co/storage/v1/object/public/cursos/descripciones/01.webp" alt="Bloque 1" />\n` +
        `<p>Temario completo del diplomado.</p>\n` +
        `<img src="https://example.supabase.co/storage/v1/object/public/cursos/descripciones/02.webp" alt="" />`,
    );
  });

  it("permite reordenar y eliminar imágenes sin cuadros de texto innecesarios", () => {
    const onChange = vi.fn();
    render(
      <DescEditor
        value='<img src="https://example.supabase.co/storage/v1/object/public/cursos/a.webp" alt="A" /><img src="https://example.supabase.co/storage/v1/object/public/cursos/b.webp" alt="B" />'
        onChange={onChange}
      />,
    );

    expect(screen.getByText("Imagen 1")).toBeInTheDocument();
    expect(screen.getByText("Imagen 2")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();

    /* Bajar bloque 1 lo intercambia con el bloque 2 */
    fireEvent.click(screen.getByRole("button", { name: "Bajar bloque 1" }));
    expect(onChange).toHaveBeenLastCalledWith(
      `<img src="https://example.supabase.co/storage/v1/object/public/cursos/b.webp" alt="B" />\n` +
        `<img src="https://example.supabase.co/storage/v1/object/public/cursos/a.webp" alt="A" />`,
    );

    /* Eliminar bloque 1 deja solo el segundo */
    fireEvent.click(screen.getByRole("button", { name: "Eliminar bloque 1" }));
    expect(onChange).toHaveBeenLastCalledWith(`<img src="https://example.supabase.co/storage/v1/object/public/cursos/a.webp" alt="A" />`);
  });
});
