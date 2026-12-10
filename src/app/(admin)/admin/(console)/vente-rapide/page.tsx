import type { Metadata } from "next";

import { QuickSaleForm } from "@/components/admin/quick-sale-form";
import { ForbiddenNotice, PageHeader } from "@/components/admin/ui";
import { listDeliveryZones } from "@/features/checkout/server/delivery";
import { staffPageAccess } from "@/server/auth/staff-page";

export const metadata: Metadata = { title: "Vente rapide" };

export default async function QuickSalePage() {
  const { session, allowed } = await staffPageAccess("orders.manage");
  if (!allowed) return <ForbiddenNotice what="la vente rapide" />;
  const zones = await listDeliveryZones();
  return (
    <>
      <PageHeader
        title="Vente rapide"
        description="Vente au comptoir, par WhatsApp, téléphone ou réseaux sociaux. Même moteur que la boutique : prix relus en base, stock réservé ou sorti automatiquement, historique à votre nom."
      />
      <QuickSaleForm
        zones={zones.map((z) => ({ id: z.id, name: z.name, fee: z.fee }))}
        canSeeStock={session.permissions.has("inventory.read")}
      />
    </>
  );
}
