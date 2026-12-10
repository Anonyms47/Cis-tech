import "server-only";

import { toXof, type Xof } from "@/lib/commerce/money";
import { asUser, withActor, type Tx } from "@/server/db/client";

import {
  ACTIVE_QUEUES,
  ORDER_QUEUES,
  queueByKey,
  type Axis,
  type QueueClause,
  type QueueKey,
  type TransitionRule,
} from "../workflow";

/**
 * Lectures de la console sous l'IDENTITÉ de l'agent (`authenticated` + RLS) : un rôle sans
 * `orders.read` ne lit aucune ligne, même si une page oubliait sa garde.
 */

export const ORDERS_PAGE_SIZE = 20;

export interface AdminOrderRow {
  id: string;
  orderNumber: string;
  placedAt: Date;
  contactName: string;
  contactPhone: string;
  zoneName: string | null;
  district: string | null;
  itemCount: number;
  total: Xof;
  deliveryFeeStatus: string;
  commercial: string;
  fulfillment: string;
  payment: string;
  source: string;
  isDemo: boolean;
  version: number;
  /** Membre de l'équipe responsable du suivi (null : non affectée). */
  assignedTo: string | null;
}

type RawRow = {
  id: string;
  order_number: string;
  placed_at: Date;
  contact_name: string;
  contact_phone: string;
  delivery_zone_name: string | null;
  district: string | null;
  item_count: number;
  total_xof: number;
  delivery_fee_status: string;
  commercial_status: string;
  fulfillment_status: string;
  payment_state: string;
  source: string;
  is_demo: boolean;
  version: number;
  assigned_to: string | null;
};

function toRow(r: RawRow): AdminOrderRow {
  return {
    id: r.id,
    orderNumber: r.order_number,
    placedAt: r.placed_at,
    contactName: r.contact_name,
    contactPhone: r.contact_phone,
    zoneName: r.delivery_zone_name,
    district: r.district,
    itemCount: r.item_count,
    total: toXof(r.total_xof),
    deliveryFeeStatus: r.delivery_fee_status,
    commercial: r.commercial_status,
    fulfillment: r.fulfillment_status,
    payment: r.payment_state,
    source: r.source,
    isDemo: r.is_demo,
    version: r.version,
    assignedTo: r.assigned_to,
  };
}

/** Condition paramétrée « appartient à la file » (aucun SQL construit par concaténation). */
function queueCondition(tx: Tx, key: QueueKey | null) {
  if (key === null) return tx`true`;
  // Copie modifiable des clauses (les constantes sont en lecture seule), envoyée en jsonb.
  const clauses = tx.json(
    queueByKey(key).clauses.map((clause: QueueClause) =>
      Object.fromEntries(Object.entries(clause).map(([axis, values]) => [axis, [...values]])),
    ),
  );
  return tx`exists (
    select 1 from jsonb_array_elements(${clauses}) c
    where (not c ? 'commercial' or o.commercial_status::text in (select jsonb_array_elements_text(c->'commercial')))
      and (not c ? 'fulfillment' or o.fulfillment_status::text in (select jsonb_array_elements_text(c->'fulfillment')))
      and (not c ? 'payment' or o.payment_state::text in (select jsonb_array_elements_text(c->'payment'))))`;
}

/** Recherche : référence (CT-…), chiffres du téléphone ou nom. */
function searchCondition(tx: Tx, q: string | null) {
  const term = q?.trim().slice(0, 80) ?? "";
  if (term === "") return tx`true`;
  const digits = term.replace(/\D/g, "");
  const like = `%${term.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  return tx`(
    o.order_number ilike ${like}
    or o.contact_name ilike ${like}
    or (${digits.length >= 4} and regexp_replace(o.contact_phone::text, '\\D', '', 'g') like ${`%${digits}%`})
  )`;
}

export type AssigneeFilter = "me" | "none" | null;

/** Filtre d'affectation : « mes commandes » se résout sur l'identité serveur, jamais sur un paramètre. */
function assigneeCondition(tx: Tx, filter: AssigneeFilter, userId: string) {
  if (filter === "me") return tx`o.assigned_to = ${userId}::uuid`;
  if (filter === "none") return tx`o.assigned_to is null`;
  return tx`true`;
}

export interface OrderListQuery {
  queue: QueueKey | null;
  q: string | null;
  page: number;
  assignee?: AssigneeFilter;
}

export async function listAdminOrders(
  userId: string,
  query: OrderListQuery,
): Promise<{ rows: AdminOrderRow[]; total: number }> {
  const offset = (Math.max(1, query.page) - 1) * ORDERS_PAGE_SIZE;
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<(RawRow & { full_count: number })[]>`
      select o.id, o.order_number, o.placed_at, o.contact_name, o.contact_phone::text as contact_phone,
             o.delivery_zone_name, o.delivery_address->>'district' as district,
             (select coalesce(sum(oi.quantity), 0)::int from public.order_items oi where oi.order_id = o.id) as item_count,
             o.total_xof, o.delivery_fee_status, o.commercial_status::text, o.fulfillment_status::text,
             o.payment_state::text, o.source, o.is_demo, o.version, o.assigned_to,
             count(*) over ()::int as full_count
      from public.orders o
      where ${queueCondition(tx, query.queue)} and ${searchCondition(tx, query.q)}
        and ${assigneeCondition(tx, query.assignee ?? null, userId)}
      order by o.placed_at desc, o.id
      limit ${ORDERS_PAGE_SIZE} offset ${offset}`;
    return { rows: rows.map(toRow), total: rows[0]?.full_count ?? 0 };
  });
}

/** Compteurs de toutes les files en une requête (tableau de bord, onglets). */
export async function countOrdersByQueue(userId: string): Promise<Record<QueueKey, number>> {
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<{ c: string; f: string; p: string; n: number }[]>`
      select commercial_status::text as c, fulfillment_status::text as f, payment_state::text as p,
             count(*)::int as n
      from public.orders group by 1, 2, 3`;
    const counts = Object.fromEntries(ORDER_QUEUES.map((q) => [q.key, 0])) as Record<
      QueueKey,
      number
    >;
    for (const row of rows) {
      for (const queue of ORDER_QUEUES) {
        const match = queue.clauses.some((clause) =>
          (Object.entries(clause) as [Axis, readonly string[]][]).every(([axis, values]) =>
            values.includes(axis === "commercial" ? row.c : axis === "fulfillment" ? row.f : row.p),
          ),
        );
        if (match) counts[queue.key] += row.n;
      }
    }
    return counts;
  });
}

export interface DashboardOrders {
  counts: Record<QueueKey, number>;
  /** Plus anciennes demandes en attente : le délai de rappel est l'indicateur clé. */
  oldestRequests: AdminOrderRow[];
  today: { count: number; total: Xof };
  /** Commandes en cours (ni annulées ni clôturées) sans responsable, et celles de l'agent. */
  assignment: { unassigned: number; mine: number };
}

export async function getDashboardOrders(userId: string): Promise<DashboardOrders> {
  const counts = await countOrdersByQueue(userId);
  return withActor(asUser(userId), async (tx) => {
    const oldest = await tx<RawRow[]>`
      select o.id, o.order_number, o.placed_at, o.contact_name, o.contact_phone::text as contact_phone,
             o.delivery_zone_name, o.delivery_address->>'district' as district,
             (select coalesce(sum(oi.quantity), 0)::int from public.order_items oi where oi.order_id = o.id) as item_count,
             o.total_xof, o.delivery_fee_status, o.commercial_status::text, o.fulfillment_status::text,
             o.payment_state::text, o.source, o.is_demo, o.version, o.assigned_to
      from public.orders o where o.commercial_status = 'request'
      order by o.placed_at asc limit 5`;
    // « Aujourd'hui » au sens de Dakar, pas du serveur.
    const [today] = await tx<{ n: number; total: number }[]>`
      select count(*)::int as n, coalesce(sum(total_xof), 0)::bigint as total
      from public.orders
      where (placed_at at time zone 'Africa/Dakar')::date = (now() at time zone 'Africa/Dakar')::date
        and commercial_status <> 'cancelled'`;
    const [assignment] = await tx<{ unassigned: number; mine: number }[]>`
      select count(*) filter (where assigned_to is null)::int as unassigned,
             count(*) filter (where assigned_to = ${userId}::uuid)::int as mine
      from public.orders
      where commercial_status not in ('cancelled', 'closed')`;
    return {
      counts,
      oldestRequests: oldest.map(toRow),
      today: { count: today?.n ?? 0, total: toXof(today?.total ?? 0) },
      assignment: { unassigned: assignment?.unassigned ?? 0, mine: assignment?.mine ?? 0 },
    };
  });
}

export { ACTIVE_QUEUES };

// ---------------------------------------------------------------------------
// Détail
// ---------------------------------------------------------------------------

export interface AdminOrderDetail extends AdminOrderRow {
  contactEmail: string | null;
  address: {
    district: string | null;
    landmark: string | null;
    instructions: string | null;
    secondaryPhone: string | null;
    gps: { lat: number; lng: number } | null;
  };
  customerNote: string | null;
  paymentMethod: string | null;
  subtotal: Xof;
  deliveryFee: Xof;
  lines: {
    id: string;
    productName: string;
    variantName: string;
    sku: string;
    quantity: number;
    unitPrice: Xof;
    lineTotal: Xof;
    /** Stock actuel de la variante (lecture `inventory.read`) ; null si non autorisé. */
    available: number | null;
  }[];
  events: {
    id: number;
    axis: string;
    from: string | null;
    to: string;
    reason: string | null;
    actor: string | null;
    at: Date;
  }[];
  rules: TransitionRule[];
}

export async function getAdminOrder(
  userId: string,
  orderNumber: string,
): Promise<AdminOrderDetail | null> {
  return withActor(asUser(userId), async (tx) => {
    const [order] = await tx<
      (RawRow & {
        contact_email: string | null;
        delivery_address: Record<string, unknown>;
        customer_note: string | null;
        payment_method: string | null;
        subtotal_xof: number;
        delivery_fee_xof: number;
      })[]
    >`
      select o.id, o.order_number, o.placed_at, o.contact_name, o.contact_phone::text as contact_phone,
             o.contact_email::text as contact_email, o.delivery_zone_name, o.delivery_address,
             o.delivery_address->>'district' as district, 0 as item_count,
             o.total_xof, o.subtotal_xof, o.delivery_fee_xof, o.delivery_fee_status,
             o.commercial_status::text, o.fulfillment_status::text, o.payment_state::text,
             o.payment_method::text, o.customer_note, o.source, o.is_demo, o.version, o.assigned_to
      from public.orders o where o.order_number = ${orderNumber}`;
    if (!order) return null;

    const lines = await tx<
      {
        id: string;
        product_name: string;
        variant_name: string;
        sku: string;
        quantity: number;
        unit_price_xof: number;
        line_total_xof: number;
        available: number | null;
      }[]
    >`
      select oi.id, oi.product_name, oi.variant_name, oi.sku, oi.quantity, oi.unit_price_xof,
             oi.line_total_xof, il.available
      from public.order_items oi
      left join public.inventory_levels il on il.variant_id = oi.variant_id
      where oi.order_id = ${order.id}
      order by oi.created_at, oi.product_name, oi.id`;

    const events = await tx<
      {
        id: number;
        axis: string;
        from_value: string | null;
        to_value: string;
        reason: string | null;
        actor: string | null;
        created_at: Date;
      }[]
    >`
      select e.id, e.axis, e.from_value, e.to_value, e.reason, e.created_at,
             case when e.actor_id is null then null
                  else coalesce((select p.display_name from public.profiles p where p.id = e.actor_id), 'Membre de l''équipe') end as actor
      from public.order_events e where e.order_id = ${order.id}
      order by e.id desc`;

    const rules = await tx<
      { axis: Axis; from_value: string; to_value: string; requires_reason: boolean }[]
    >`
      select axis, from_value, to_value, requires_reason from public.order_transition_rules`;

    const address = order.delivery_address;
    const str = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v : null);
    const gps = address.gps as { lat?: unknown; lng?: unknown } | undefined;
    return {
      ...toRow({ ...order, item_count: lines.reduce((n, l) => n + l.quantity, 0) }),
      contactEmail: order.contact_email,
      address: {
        district: str(address.district),
        landmark: str(address.landmark),
        instructions: str(address.instructions),
        secondaryPhone: str(address.secondary_phone),
        gps:
          typeof gps?.lat === "number" && typeof gps.lng === "number"
            ? { lat: gps.lat, lng: gps.lng }
            : null,
      },
      customerNote: order.customer_note,
      paymentMethod: order.payment_method,
      subtotal: toXof(order.subtotal_xof),
      deliveryFee: toXof(order.delivery_fee_xof),
      lines: lines.map((l) => ({
        id: l.id,
        productName: l.product_name,
        variantName: l.variant_name,
        sku: l.sku,
        quantity: l.quantity,
        unitPrice: toXof(l.unit_price_xof),
        lineTotal: toXof(l.line_total_xof),
        available: l.available,
      })),
      events: events.map((e) => ({
        id: e.id,
        axis: e.axis,
        from: e.from_value,
        to: e.to_value,
        reason: e.reason,
        actor: e.actor,
        at: e.created_at,
      })),
      rules: rules.map((r) => ({
        axis: r.axis,
        from: r.from_value,
        to: r.to_value,
        requiresReason: r.requires_reason,
      })),
    };
  });
}

// ---------------------------------------------------------------------------
// Écritures (toujours via les fonctions SQL contrôlées)
// ---------------------------------------------------------------------------

export type TransitionOutcome =
  | { ok: true; version: number }
  | {
      ok: false;
      reason:
        | "version_conflict"
        | "invalid_transition"
        | "insufficient_stock"
        | "reason_required"
        | "not_allowed"
        | "not_found"
        | "rule";
      message: string;
    };

const HINT_MESSAGES: Record<string, string> = {
  version_conflict:
    "La commande a été modifiée entre-temps par un collègue. La page a été actualisée : vérifiez son état avant de recommencer.",
  not_assignable: "Une commande annulée ou clôturée ne peut plus être affectée.",
  invalid_assignee:
    "Ce membre ne peut pas suivre de commandes (compte inactif ou droits insuffisants).",
  invalid_transition: "Cette étape n'est plus possible depuis l'état actuel de la commande.",
  insufficient_stock:
    "Stock disponible insuffisant pour confirmer : réapprovisionnez ou ajustez la commande avec le client.",
  reason_required: "Un motif est obligatoire pour cette action.",
  not_confirmed: "La commande doit être confirmée avant la préparation.",
  already_shipped: "Commande déjà remise au livreur : passez par un retour.",
  not_closable: "Clôture impossible : la livraison et l'encaissement doivent être résolus.",
};

function pgError(error: unknown): { code?: string; hint?: string } {
  return typeof error === "object" && error !== null
    ? (error as { code?: string; hint?: string })
    : {};
}

export async function transitionOrder(
  userId: string,
  input: {
    orderId: string;
    axis: Axis;
    to: string;
    expectedVersion: number;
    reason: string | null;
  },
): Promise<TransitionOutcome> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ result: { version?: number } }[]>`
      select public.order_transition(${input.orderId}::uuid, ${input.axis}, ${input.to},
                                     ${input.expectedVersion}::int, ${input.reason}) as result`,
    );
    return { ok: true, version: Number(row?.result.version ?? input.expectedVersion + 1) };
  } catch (error) {
    const { code, hint } = pgError(error);
    if (code === "42501")
      return {
        ok: false,
        reason: "not_allowed",
        message: "Vous n'avez pas le droit d'effectuer cette action.",
      };
    if (code === "P0002")
      return { ok: false, reason: "not_found", message: "Commande introuvable." };
    if (hint && HINT_MESSAGES[hint]) {
      const reason =
        (
          [
            "version_conflict",
            "invalid_transition",
            "insufficient_stock",
            "reason_required",
          ] as const
        ).find((r) => r === hint) ?? "rule";
      return { ok: false, reason, message: HINT_MESSAGES[hint] };
    }
    throw error;
  }
}

export async function addOrderNote(
  userId: string,
  orderId: string,
  note: string,
): Promise<boolean> {
  try {
    await withActor(
      asUser(userId),
      (tx) => tx`select public.order_add_note(${orderId}::uuid, ${note})`,
    );
    return true;
  } catch (error) {
    const { code } = pgError(error);
    if (code === "42501" || code === "22023" || code === "P0002") return false;
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Affectation (D-046)
// ---------------------------------------------------------------------------

export interface OrderAssignee {
  userId: string;
  displayName: string;
}

/** Membres actifs pouvant suivre une commande (`orders.manage`), via `public.order_assignees()`. */
export async function listOrderAssignees(userId: string): Promise<OrderAssignee[]> {
  return withActor(asUser(userId), async (tx) => {
    const rows = await tx<{ user_id: string; display_name: string }[]>`
      select user_id, display_name from public.order_assignees()`;
    return rows.map((r) => ({ userId: r.user_id, displayName: r.display_name }));
  });
}

export type AssignOutcome =
  | { ok: true; changed: boolean }
  | {
      ok: false;
      reason:
        "version_conflict" | "not_assignable" | "invalid_assignee" | "not_allowed" | "not_found";
      message: string;
    };

export async function assignOrder(
  userId: string,
  input: { orderId: string; assignee: string | null; expectedVersion: number },
): Promise<AssignOutcome> {
  try {
    const [row] = await withActor(
      asUser(userId),
      (tx) => tx<{ result: { changed?: boolean } }[]>`
      select public.order_assign(${input.orderId}::uuid, ${input.assignee}::uuid,
                                 ${input.expectedVersion}::int) as result`,
    );
    return { ok: true, changed: row?.result.changed !== false };
  } catch (error) {
    const { code, hint } = pgError(error);
    if (code === "42501")
      return {
        ok: false,
        reason: "not_allowed",
        message: "Vous n'avez pas le droit d'affecter des commandes.",
      };
    if (code === "P0002")
      return { ok: false, reason: "not_found", message: "Commande introuvable." };
    if (hint === "version_conflict" || hint === "not_assignable" || hint === "invalid_assignee")
      return { ok: false, reason: hint, message: HINT_MESSAGES[hint] ?? "Affectation refusée." };
    throw error;
  }
}
