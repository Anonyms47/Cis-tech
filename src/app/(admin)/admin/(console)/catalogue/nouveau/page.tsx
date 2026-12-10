import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ProductForm } from "@/components/admin/catalog/product-form";
import { ForbiddenNotice, PageHeader, Panel } from "@/components/admin/ui";
import { listCategoryOptions } from "@/features/catalog/server/admin-catalog";
import { staffPageAccess } from "@/server/auth/staff-page";

export const metadata: Metadata = { title: "Nouveau produit" };

export default async function NewProductPage() {
  const { session, allowed } = await staffPageAccess("catalog.write");
  if (!allowed) return <ForbiddenNotice what="la création de produits" />;
  const categories = await listCategoryOptions(session.userId);

  return (
    <>
      <div className="px-4 pt-6 sm:px-8 lg:pt-10">
        <Link
          href="/admin/catalogue"
          className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-fg-muted hover:text-fg"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Catalogue
        </Link>
      </div>
      <PageHeader
        title="Nouveau produit"
        description="Le produit est créé en brouillon, invisible de la boutique jusqu'à sa publication."
      />
      <div className="flex max-w-3xl flex-col gap-4 px-4 sm:px-8">
        <p className="rounded-md bg-demo px-4 py-2.5 text-sm text-on-demo">
          Démonstration : tout produit créé ici est fictif [DÉMO] et sera effacé par la remise à
          zéro de la démonstration. N&apos;inventez ni caractéristique, ni garantie, ni prix
          présentés comme ceux de CIS-TECH.
        </p>
        <Panel>
          <ProductForm mode="create" categories={categories} />
        </Panel>
      </div>
    </>
  );
}
