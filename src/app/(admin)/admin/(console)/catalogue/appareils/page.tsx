import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { DeviceCreateForm, DeviceRowEditor } from "@/components/admin/catalog/compatibility";
import { ForbiddenNotice, PageHeader, Panel } from "@/components/admin/ui";
import { Badge } from "@/components/ui/badge";
import { catalogEditsAreDemo, listDevices } from "@/features/catalog/server/admin-catalog";
import { staffPageAccess } from "@/server/auth/staff-page";

export const metadata: Metadata = { title: "Appareils" };

export default async function DevicesPage() {
  const { session, allowed } = await staffPageAccess("catalog.read");
  if (!allowed) return <ForbiddenNotice what="les appareils" />;
  const canWrite = session.permissions.has("catalog.write");
  const [devices, editsAreDemo] = await Promise.all([
    listDevices(session.userId),
    catalogEditsAreDemo(session.userId),
  ]);

  return (
    <>
      <PageHeader
        title="Appareils"
        description="Modèles d'appareils utilisés par la compatibilité, le Finder et la recherche par appareil. Une compatibilité se vérifie sur la fiche produit ; elle ne se déduit jamais de la connectique."
        actions={
          <Link
            href="/admin/catalogue"
            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-fg-muted hover:text-fg"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Catalogue
          </Link>
        }
      />
      <div className="flex flex-col gap-6 px-4 sm:px-8">
        {canWrite ? (
          <Panel title="Nouveau modèle">
            <DeviceCreateForm />
            {editsAreDemo ? (
              <p className="mt-3 text-sm text-fg-muted">
                En démonstration, les modèles créés sont fictifs, ne guident jamais le Finder et
                sont effacés à la réinitialisation. Les modèles relevés sur le site officiel gardent
                leur nom.
              </p>
            ) : null}
          </Panel>
        ) : null}
        <Panel title={`${devices.length} modèle${devices.length > 1 ? "s" : ""}`}>
          {devices.length === 0 ? (
            <p className="text-sm text-fg-muted">Aucun modèle pour l&apos;instant.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {devices.map((device) =>
                canWrite && !(editsAreDemo && !device.isDemo) ? (
                  <li key={device.id}>
                    <DeviceRowEditor device={device} />
                  </li>
                ) : (
                  <li key={device.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
                    <span className="font-medium text-fg">{device.name}</span>
                    {device.family ? <Badge tone="neutral">{device.family}</Badge> : null}
                    {device.isDemo ? (
                      <Badge tone="demo">[DÉMO]</Badge>
                    ) : (
                      <span className="text-fg-muted">relevé sur le site officiel</span>
                    )}
                    <span className="text-fg-muted">
                      · {device.productCount} produit{device.productCount > 1 ? "s" : ""}
                    </span>
                  </li>
                ),
              )}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
