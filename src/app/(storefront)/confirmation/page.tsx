import { MessageCircle } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { Container } from "@/components/layout/container";
import { CopyButton } from "@/components/shared/copy-button";
import { OrderReceipt } from "@/components/storefront/order-receipt";
import { buttonStyles } from "@/components/ui/button";
import { getServerEnv } from "@/config/env.server";
import { getTrackedOrder } from "@/features/checkout/server/tracking";
import { buildOrderMessage } from "@/features/messaging/order-message";
import { logger } from "@/lib/logger";
import { buildWhatsAppLink } from "@/lib/whatsapp/link";
import { resolveOrderWhatsAppNumber } from "@/server/demo/policy";
import { enforceRateLimit } from "@/server/security/rate-limit";

export const metadata: Metadata = {
  title: "Commande enregistrée",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ConfirmationPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const reference = typeof params.commande === "string" ? params.commande : "";
  const token = typeof params.jeton === "string" ? params.jeton : "";
  const allowed = (await enforceRateLimit("orderTracking")).allowed;
  const order = allowed ? await getTrackedOrder(reference, token) : null;

  if (!order) {
    return (
      <Container className="flex flex-col items-start gap-4 py-16">
        <h1 className="font-display text-3xl font-semibold">
          {allowed ? "Lien de commande invalide" : "Trop de tentatives"}
        </h1>
        <p className="max-w-prose text-fg-muted">
          {allowed
            ? "Ce lien est incomplet ou ne correspond à aucune commande. Vérifie le lien reçu après ta commande."
            : "Patiente quelques minutes avant de réessayer."}
        </p>
        <Link href="/suivi" className={buttonStyles({ variant: "secondary" })}>
          Suivre une commande
        </Link>
      </Container>
    );
  }

  const env = getServerEnv();
  // Démonstration : uniquement le numéro de test interne, jamais celui de CIS-TECH.
  const whatsappNumber = resolveOrderWhatsAppNumber(env, null);
  const message = buildOrderMessage(order);
  const whatsappHref = whatsappNumber ? buildWhatsAppLink(whatsappNumber, message) : null;
  const trackingPath = `/suivi?commande=${encodeURIComponent(order.orderNumber)}&jeton=${encodeURIComponent(token)}`;
  const trackingUrl = new URL(trackingPath, env.NEXT_PUBLIC_APP_URL).toString();
  logger.info("order.whatsapp_message_prepared", {
    demo: order.isDemo,
    withLink: Boolean(whatsappHref),
  });

  return (
    <>
      <section data-surface="dark" className="bg-background text-fg">
        <Container className="flex flex-col gap-6 py-12 sm:py-16">
          <p className="text-xs font-semibold tracking-[0.18em] text-fg-muted uppercase">
            {order.isDemo ? "Démonstration · commande fictive" : "Commande enregistrée"}
          </p>
          <h1 className="font-display text-4xl font-semibold tracking-tight sm:text-5xl">
            Merci{order.firstName && !order.firstName.startsWith("[") ? `, ${order.firstName}` : ""}
            .
          </h1>
          <p className="max-w-2xl text-lg text-fg-muted">
            Ta demande est enregistrée. La boutique doit encore la confirmer : tu seras contacté au{" "}
            <span className="tabular whitespace-nowrap">{order.maskedPhone}</span>.
            {order.isDemo ? " Ici, personne ne sera contacté : rien n'est transmis." : ""}
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <p className="flex flex-col">
              <span className="text-sm text-fg-muted">Référence</span>
              <span
                className="tabular font-display text-2xl font-semibold"
                data-testid="order-number"
              >
                {order.orderNumber}
              </span>
            </p>
            <CopyButton value={order.orderNumber} label="Copier la référence" size="sm" />
          </div>
        </Container>
      </section>

      <Container className="grid gap-12 py-12 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <OrderReceipt order={order} />
        <aside className="flex flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
          <div className="chamfer flex flex-col gap-4 bg-surface-muted p-6">
            <h2 className="font-display text-lg font-semibold">Suivre ma commande</h2>
            <p className="text-sm text-fg-muted">
              Garde ce lien privé : avec la référence, il donne accès au suivi.
            </p>
            <Link
              href={{ pathname: "/suivi", query: { commande: order.orderNumber, jeton: token } }}
              className={buttonStyles({})}
            >
              Ouvrir le suivi
            </Link>
            <CopyButton
              value={trackingUrl}
              label="Copier le lien de suivi"
              testId="copy-tracking"
            />
          </div>
          <div className="chamfer flex flex-col gap-4 bg-surface-muted p-6">
            <h2 className="font-display text-lg font-semibold">Échanger sur WhatsApp</h2>
            <p className="text-sm text-fg-muted">
              Le message reprend ta référence et ton récapitulatif. L&apos;envoyer ne confirme pas
              la vente : la boutique te répondra.
            </p>
            {whatsappHref ? (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonStyles({})}
              >
                <MessageCircle aria-hidden="true" className="size-4" />
                {order.isDemo ? "Ouvrir WhatsApp (numéro de test)" : "Ouvrir WhatsApp"}
              </a>
            ) : (
              <p className="border-l-2 border-warning pl-3 text-sm" data-testid="whatsapp-disabled">
                {order.isDemo
                  ? "Démonstration : aucun numéro de CIS-TECH n'est utilisé. Tu peux seulement copier le message."
                  : "WhatsApp n'est pas encore configuré."}
              </p>
            )}
            <CopyButton value={message} label="Copier le message" variant="secondary" />
            <details className="text-sm">
              <summary className="min-h-11 cursor-pointer py-2 font-medium">
                Voir le message
              </summary>
              <pre
                className="bg-background p-3 font-sans text-xs leading-relaxed break-words whitespace-pre-wrap text-fg-muted"
                data-testid="whatsapp-message"
              >
                {message}
              </pre>
            </details>
          </div>
        </aside>
      </Container>
    </>
  );
}
