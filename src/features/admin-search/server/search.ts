import "server-only";

import type { Route } from "next";

import { listAdminProducts } from "@/features/catalog/server/admin-catalog";
import { listAdminOrders } from "@/features/orders/server/admin-orders";
import { STAFF_STATUS_LABELS } from "@/features/orders/workflow";
import { formatXof } from "@/lib/commerce/money";
import type { StaffSession } from "@/server/auth/staff";

import { SEARCH_GROUP_LIMIT, type SearchGroup } from "../rules";

const PRODUCT_STATUS: Record<string, string> = {
  active: "Publié",
  draft: "Brouillon",
  archived: "Archivé",
};

function listHref(path: string, q: string): Route {
  return `${path}?q=${encodeURIComponent(q)}` as Route;
}

/**
 * Recherche globale (AD-01, D-050). Chaque groupe n'est interrogé QUE si l'agent a la
 * permission de lecture correspondante, et la requête s'exécute sous son identité :
 * les politiques RLS restent la barrière finale. Réutilise les requêtes des listes
 * pour que la palette et les listes filtrées trouvent exactement les mêmes résultats.
 */
export async function globalSearch(session: StaffSession, q: string): Promise<SearchGroup[]> {
  const groups: Promise<SearchGroup>[] = [];

  if (session.permissions.has("orders.read")) {
    groups.push(
      listAdminOrders(session.userId, { queue: null, q, page: 1 }).then(({ rows, total }) => ({
        key: "orders",
        label: "Commandes",
        hits: rows.slice(0, SEARCH_GROUP_LIMIT).map((row) => ({
          id: row.id,
          title: `${row.orderNumber} · ${row.contactName}`,
          detail: `${STAFF_STATUS_LABELS.commercial[row.commercial] ?? row.commercial} · ${formatXof(row.total)}${row.isDemo ? " · [DÉMO]" : ""}`,
          href: `/admin/commandes/${encodeURIComponent(row.orderNumber)}` as Route,
        })),
        more: total > SEARCH_GROUP_LIMIT ? listHref("/admin/commandes", q) : null,
      })),
    );
  }

  if (session.permissions.has("catalog.read")) {
    // « tous » exclut les archives dans la liste ; la recherche globale les inclut
    // pour retrouver un produit retiré, d'où deux appels bornés.
    groups.push(
      Promise.all([
        listAdminProducts(session.userId, { filter: "tous", categoryId: null, q, page: 1 }),
        listAdminProducts(session.userId, { filter: "archives", categoryId: null, q, page: 1 }),
      ]).then(([current, archived]) => {
        const rows = [...current.rows, ...archived.rows];
        const total = current.total + archived.total;
        return {
          key: "products",
          label: "Produits",
          hits: rows.slice(0, SEARCH_GROUP_LIMIT).map((row) => ({
            id: row.id,
            title: row.name,
            detail: [
              PRODUCT_STATUS[row.status] ?? row.status,
              row.categoryName,
              row.isDemo ? "[DÉMO]" : null,
            ]
              .filter(Boolean)
              .join(" · "),
            href: `/admin/catalogue/${row.id}` as Route,
          })),
          // Les archives ne sont visibles que sous leur filtre : le lien s'y adapte.
          more:
            total > SEARCH_GROUP_LIMIT
              ? current.total > 0
                ? listHref("/admin/catalogue", q)
                : (`/admin/catalogue?statut=archives&q=${encodeURIComponent(q)}` as Route)
              : null,
        };
      }),
    );
  }

  return (await Promise.all(groups)).filter((group) => group.hits.length > 0);
}
