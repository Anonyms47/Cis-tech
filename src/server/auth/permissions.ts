/**
 * Codes de permission. La correspondance rôle → permissions fait foi EN BASE
 * (tables `roles`, `permissions`, `role_permissions`, fonction `has_permission`),
 * où elle est appliquée par les politiques RLS. Cette liste doit rester synchronisée
 * avec les insertions dans `public.permissions` de toutes les migrations (vérifié par tests/unit/permissions-sync.test.ts).
 */
export const PERMISSIONS = [
  "dashboard.view",
  "catalog.read",
  "catalog.write",
  "inventory.read",
  "inventory.adjust",
  "orders.read",
  "orders.manage",
  "payments.refund",
  "customers.read",
  "customers.manage",
  "promotions.manage",
  "media.manage",
  "delivery.manage",
  "warranties.manage",
  "reports.view",
  "margins.view",
  "settings.manage",
  "users.manage",
  "audit.read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];
