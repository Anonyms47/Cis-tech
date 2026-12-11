import type { Metadata, Viewport } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";

import { MotionProvider } from "@/components/animations/motion-provider";
import { DemoBanner } from "@/components/shared/demo-banner";
import { SkipLink } from "@/components/shared/skip-link";
import { isAccessGated, isIndexingAllowed } from "@/config/env.schema";
import { getServerEnv } from "@/config/env.server";
import { LOCALE } from "@/config/locale";
import { SITE } from "@/config/site";
import { manrope, spaceGrotesk } from "@/styles/fonts";

import "@/styles/globals.css";

export function generateMetadata(): Metadata {
  const env = getServerEnv();
  const indexable = isIndexingAllowed(env);
  return {
    metadataBase: new URL(env.NEXT_PUBLIC_APP_URL),
    title: {
      default: env.DEMO_MODE ? `${SITE.brandName} — Démonstration non officielle` : SITE.brandName,
      template: `%s · ${SITE.brandName}`,
    },
    description: env.DEMO_MODE
      ? SITE.disclaimer
      : `${SITE.brandName} : ${SITE.tagline}. Écouteurs, batteries, chargeurs et accessoires tech à Dakar.`,
    applicationName: SITE.brandName,
    robots: indexable
      ? { index: true, follow: true }
      : { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
    icons: {
      icon: [
        { url: "/brand/favicons/favicon.svg", type: "image/svg+xml" },
        { url: "/brand/favicons/favicon.ico", sizes: "48x48" },
        { url: "/brand/favicons/favicon-32.png", sizes: "32x32", type: "image/png" },
        { url: "/brand/favicons/favicon-16.png", sizes: "16x16", type: "image/png" },
      ],
      apple: [{ url: "/brand/app-icons/apple-touch-icon.png", sizes: "180x180" }],
    },
    formatDetection: { telephone: false, email: false, address: false },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // CSP à nonce (D-007) : chaque page est rendue à la demande pour recevoir le nonce de sa
  // requête. Une page pré-rendue au build n'aurait aucun nonce et ses scripts seraient bloqués.
  await connection();
  const env = getServerEnv();
  return (
    <html lang={LOCALE.htmlLang} className={`${manrope.variable} ${spaceGrotesk.variable}`}>
      {/*
        Manifeste PWA déclaré seulement si l'accès est libre. Derrière la Basic Auth de
        préproduction, installer l'application n'a pas de sens, et le chargeur de manifeste
        de WebKit annule la requête au lieu de répondre au défi (401 en console). Le fichier
        reste servi, et protégé, à /manifest.webmanifest.
      */}
      {isAccessGated(env) ? null : (
        <head>
          <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
        </head>
      )}
      <body>
        <SkipLink />
        {env.DEMO_MODE ? <DemoBanner /> : null}
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
