import type { Metadata } from "next";

import { Container } from "@/components/layout/container";
import { CheckoutFlow } from "@/components/storefront/checkout-flow";
import { getServerEnv } from "@/config/env.server";
import { parseDirectParam } from "@/features/checkout/direct";
import { listDeliveryZones } from "@/features/checkout/server/delivery";

export const metadata: Metadata = {
  title: "Commande",
  robots: { index: false, follow: false },
};

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function CheckoutPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const direct = parseDirectParam(params.direct);
  const zones = await listDeliveryZones();
  const { DEMO_MODE } = getServerEnv();

  return (
    <Container className="flex flex-col gap-8 py-10 sm:py-14">
      <header className="flex flex-col gap-2">
        <p className="text-xs font-semibold tracking-[0.18em] text-fg-muted uppercase">
          {direct ? "Achat immédiat · ton panier reste intact" : "Commande sans compte"}
        </p>
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
          Finaliser ma commande
        </h1>
      </header>
      <CheckoutFlow
        zones={zones.map((z) => ({
          id: z.id,
          name: z.name,
          districts: z.districts,
          fee: z.fee,
          estimatedDelay: z.estimatedDelay,
        }))}
        direct={direct}
        demo={DEMO_MODE}
      />
    </Container>
  );
}
