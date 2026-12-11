import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { BrandCreateForm, BrandRowEditor } from "@/components/admin/catalog/brand-barcode";
import { ForbiddenNotice, PageHeader, Panel } from "@/components/admin/ui";
import { Badge } from "@/components/ui/badge";
import { listBrands } from "@/features/catalog/server/admin-catalog";
import { staffPageAccess } from "@/server/auth/staff-page";

export const metadata: Metadata = { title: "Marques" };

export default async function BrandsPage() {
  const { session, allowed } = await staffPageAccess("catalog.read");
  if (!allowed) return <ForbiddenNotice what="les marques" />;
  const canWrite = session.permissions.has("catalog.write");
  const brands = await listBrands(session.userId);

  return (
    <>
      <PageHeader
        title="Marques"
        description="Le site officiel n'indique aucune marque : n'associez une marque que si elle est connue avec certitude."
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
          <Panel title="Nouvelle marque">
            <BrandCreateForm />
            {session.source === "demo" ? (
              <p className="mt-3 text-sm text-fg-muted">
                En démonstration, les marques créées sont fictives (« [DÉMO] » dans la boutique) et
                effacées à la réinitialisation.
              </p>
            ) : null}
          </Panel>
        ) : null}
        <Panel title={`${brands.length} marque${brands.length > 1 ? "s" : ""}`}>
          {brands.length === 0 ? (
            <p className="text-sm text-fg-muted">Aucune marque pour l&apos;instant.</p>
          ) : canWrite ? (
            <ul className="flex flex-col divide-y divide-line">
              {brands.map((brand) => (
                <li key={brand.id}>
                  <BrandRowEditor brand={brand} />
                </li>
              ))}
            </ul>
          ) : (
            <ul className="flex flex-col divide-y divide-line">
              {brands.map((brand) => (
                <li key={brand.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
                  <span className="font-medium text-fg">{brand.name}</span>
                  {brand.isDemo ? <Badge tone="demo">[DÉMO]</Badge> : null}
                  {brand.isActive ? null : <Badge tone="neutral">Désactivée</Badge>}
                  <span className="text-fg-muted">
                    {brand.productCount} produit{brand.productCount > 1 ? "s" : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
