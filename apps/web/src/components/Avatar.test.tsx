import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Avatar } from "./Avatar";

describe("Avatar", () => {
  it("sin foto muestra las iniciales", () => {
    const { container } = render(<Avatar iniciales="MD" foto={null} />);
    expect(screen.getByText("MD")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });

  it("con foto muestra la imagen y, si no carga, vuelve a las iniciales", () => {
    const { container } = render(<Avatar iniciales="MD" foto="https://ejemplo.test/foto.webp" />);
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "https://ejemplo.test/foto.webp");
    expect(container.firstElementChild).toHaveClass("avatar", "avatar-foto");
    fireEvent.error(img!);
    expect(screen.getByText("MD")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });
});
