import "server-only";

import { toXof, type Xof } from "@/lib/commerce/money";
import { asVisitor, withActor } from "@/server/db/client";

export interface DeliveryZone {
  id: string;
  name: string;
  districts: string[];
  /** null : tarif non communiqué → « à confirmer », jamais 0 implicite. */
  fee: Xof | null;
  estimatedDelay: string | null;
  isDemo: boolean;
}

/** Zones actives, lues sous le rôle anon (politique `delivery_zones_read`). */
export async function listDeliveryZones(): Promise<DeliveryZone[]> {
  return withActor(asVisitor, async (tx) => {
    const rows = await tx<
      {
        id: string;
        name: string;
        districts: string[];
        fee_xof: number | null;
        estimated_delay: string | null;
        is_demo: boolean;
      }[]
    >`
      select id, name, districts, fee_xof, estimated_delay, is_demo
        from public.delivery_zones where is_active order by position, name`;
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      districts: row.districts,
      fee: row.fee_xof === null ? null : toXof(row.fee_xof),
      estimatedDelay: row.estimated_delay,
      isDemo: row.is_demo,
    }));
  });
}
