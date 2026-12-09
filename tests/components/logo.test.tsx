import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Logo } from "@/components/brand/logo";

describe("Logo", () => {
  it("expose un nom accessible et la signature complète", () => {
    render(<Logo variant="full-signature" height={120} />);
    const logo = screen.getByRole("img", { name: /CIS-TECH — La Technologie à portée de main/ });
    expect(logo.getAttribute("data-logo-mark")).toBe("fullSignature");
    expect(logo.getAttribute("fill")).toBe("currentColor");
  });

  it("utilise le Micro Mark dans un espace réduit", () => {
    render(<Logo variant="symbol" height={24} />);
    const logo = screen.getByRole("img", { name: "CIS-TECH" });
    expect(logo.getAttribute("data-logo-mark")).toBe("microMark");
    expect(logo.getAttribute("width")).toBe("24");
  });

  it("conserve les proportions du lockup horizontal", () => {
    render(<Logo context="header-desktop" />);
    const logo = screen.getByRole("img", { name: "CIS-TECH" });
    const ratio = Number(logo.getAttribute("width")) / Number(logo.getAttribute("height"));
    expect(ratio).toBeCloseTo(858.34 / 200, 2);
  });

  it("peut être décoratif (masqué des technologies d'assistance)", () => {
    const { container } = render(<Logo variant="symbol" height={64} decorative />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});
