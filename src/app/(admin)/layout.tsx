import type { Metadata } from "next";
import type { ReactNode } from "react";

/** Console d'équipe : jamais indexée, quel que soit l'environnement. */
export const metadata: Metadata = {
  title: { default: "Console", template: "%s · Console CIS-TECH" },
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false },
  },
};

export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return children;
}
