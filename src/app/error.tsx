"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { Container } from "@/components/layout/container";

/** Erreur de segment : message générique, aucun détail technique affiché. */
export default function SegmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Seul l'identifiant opaque est journalisé côté client ; le détail reste serveur.
    console.error("Erreur d'affichage", error.digest ?? "sans identifiant");
  }, [error]);

  return (
    <main id="contenu" tabIndex={-1} className="py-24">
      <Container size="prose" className="flex flex-col items-start gap-6">
        <h1 className="text-3xl font-semibold">Une erreur est survenue</h1>
        <p className="text-fg-muted">
          Nous n&apos;avons pas pu afficher cette page. Veuillez réessayer.
          {error.digest ? <span className="block text-sm">Référence : {error.digest}</span> : null}
        </p>
        <Button onClick={reset}>Réessayer</Button>
      </Container>
    </main>
  );
}
