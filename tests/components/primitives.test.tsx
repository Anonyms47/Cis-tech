import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Logo } from "@/components/brand/logo";
import { Price } from "@/components/commerce/price";
import { DemoBanner } from "@/components/shared/demo-banner";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";
import { toXof } from "@/lib/commerce/money";

describe("Button", () => {
  it("est un bouton de type « button » par défaut (pas de soumission involontaire)", () => {
    render(<Button>Ajouter</Button>);
    expect(screen.getByRole("button", { name: "Ajouter" })).toHaveAttribute("type", "button");
  });

  it("en chargement : désactivé, aria-busy, et ne déclenche pas de double action", async () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Payer
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Payer" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("IconButton", () => {
  it("expose un nom accessible malgré l'absence de texte", () => {
    render(<IconButton label="Ajouter aux favoris" icon={<svg />} />);
    expect(screen.getByRole("button", { name: "Ajouter aux favoris" })).toBeInTheDocument();
  });
});

describe("Input", () => {
  it("associe libellé, aide et erreur de manière accessible", () => {
    render(<Input label="Téléphone" hint="Format 77 123 45 67" error="Numéro invalide" required />);
    const input = screen.getByLabelText(/Téléphone/);
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Format 77 123 45 67 Numéro invalide");
    expect(screen.getByRole("alert")).toHaveTextContent("Numéro invalide");
    expect(input).toBeRequired();
  });

  it("n'indique pas d'erreur quand il n'y en a pas", () => {
    render(<Input label="Nom" />);
    expect(screen.getByLabelText("Nom")).not.toHaveAttribute("aria-invalid");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("Price", () => {
  it("affiche le montant en F CFA et signale les prix fictifs", () => {
    render(<Price amount={toXof(12500)} fictitious />);
    expect(screen.getByText(/12\s500\sF\sCFA/)).toBeInTheDocument();
    expect(screen.getByText(/prix fictif/)).toBeInTheDocument();
  });

  it("annonce le prix barré aux lecteurs d'écran", () => {
    render(<Price amount={toXof(9900)} compareAt={toXof(14900)} />);
    expect(screen.getByText("Prix précédent :")).toHaveClass("sr-only");
  });

  it("ignore un prix de comparaison inférieur (fausse promotion)", () => {
    render(<Price amount={toXof(9900)} compareAt={toXof(5000)} />);
    expect(screen.queryByText("Prix précédent :")).toBeNull();
  });
});

describe("Logo", () => {
  it("sélectionne la variante adaptée au fond et conserve les proportions", () => {
    render(<Logo variant="full" height={100} surface="dark" />);
    const img = screen.getByRole("img", { name: "CIS-TECH" });
    expect(img.getAttribute("src")).toContain("logo-primary-on-dark");
    expect(img).toHaveAttribute("height", "100");
    expect(Number(img.getAttribute("width"))).toBe(Math.round((1367 / 932) * 100));
  });

  it("utilise l'emblème seul en navigation mobile", () => {
    render(<Logo context="header-mobile" />);
    expect(screen.getByRole("img").getAttribute("src")).toContain("symbol-on-light");
  });

  it("peut être décoratif (alt vide)", () => {
    const { container } = render(<Logo context="loader" decorative />);
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
  });
});

describe("DemoBanner", () => {
  it("identifie explicitement la démonstration comme non officielle", () => {
    render(<DemoBanner />);
    const note = screen.getByRole("note", { name: "Avertissement de démonstration" });
    expect(note).toHaveTextContent(/non officielle/i);
    expect(note).toHaveTextContent(/n'est pas le site officiel de CIS-TECH/);
  });
});
