import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Avatar } from "./Avatar";

describe("Avatar", () => {
  it("muestra las iniciales, sin imagen", () => {
    const { container } = render(<Avatar iniciales="MD" />);
    expect(screen.getByText("MD")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
  });
});
