import type { Metadata } from "next";

import { Container } from "@/components/layout/container";
import { OrderReceipt } from "@/components/storefront/order-receipt";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getTrackedOrder } from "@/features/checkout/server/tracking";
import { enforceRateLimit } from "@/server/security/rate-limit";

export const metadata: Metadata = {
  title: "Suivre une commande",
  description: "Suivi d'une commande passée sans compte, avec sa référence et son lien de suivi.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function TrackingPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const reference =
    typeof params.commande === "string" ? params.commande.trim().toUpperCase().slice(0, 20) : "";
  const token = typeof params.jeton === "string" ? params.jeton.trim().slice(0, 64) : "";
  const submitted = reference !== "" || token !== "";

  let order = null;
  let problem: string | null = null;
  if (submitted) {
    if ((await enforceRateLimit("orderTracking")).allowed) {
      order = await getTrackedOrder(reference, token);
      // Même message pour une référence inconnue et un code faux : pas d'énumération.
      if (!order) problem = "Aucune commande ne correspond à cette référence et à ce code.";
    } else {
      problem = "Trop de tentatives. Patiente quelques minutes avant de réessayer.";
    }
  }

  return (
    <Container className="flex flex-col gap-10 py-10 sm:py-14">
      <header className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-[0.18em] text-fg-muted uppercase">
          Sans compte
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
          {order ? `Commande ${order.orderNumber}` : "Suivre une commande"}
        </h1>
      </header>

      {order ? (
        <OrderReceipt order={order} />
      ) : (
        <form method="get" action="/suivi" className="flex max-w-xl flex-col gap-5" noValidate>
          <p className="text-fg-muted">
            Le plus simple : ouvre le lien de suivi affiché après ta commande. Sinon, saisis la
            référence et le code de suivi contenus dans ce lien.
          </p>
          <Input
            name="commande"
            label="Référence"
            placeholder="CT-2026-000123"
            defaultValue={reference}
            autoComplete="off"
            autoCapitalize="characters"
            required
            maxLength={20}
          />
          <Input
            name="jeton"
            label="Code de suivi"
            hint="La suite de caractères après « jeton= » dans ton lien."
            defaultValue={token}
            autoComplete="off"
            spellCheck={false}
            required
            maxLength={64}
            error={problem ?? undefined}
          />
          <Button type="submit" size="lg" className="self-start">
            Voir ma commande
          </Button>
        </form>
      )}
    </Container>
  );
}
