import { Logo } from "@/components/brand/logo";
import { Container } from "@/components/layout/container";
import { SITE } from "@/config/site";

/**
 * Page d'attente TEMPORAIRE (Phase 0). Ce n'est PAS la page d'accueil commerciale,
 * qui sera conçue en phase 1 après validation de la direction artistique.
 */
export default function HomePlaceholder() {
  return (
    <main id="contenu" tabIndex={-1} className="flex min-h-[80dvh] items-center py-16">
      <Container size="prose" className="flex flex-col items-center gap-8 text-center">
        <Logo variant="full" height={160} surface="light" preload />
        <div className="flex flex-col gap-3">
          <h1 className="text-2xl font-semibold">{SITE.projectName}</h1>
          <p className="text-fg-muted">
            Projet en préparation (phase 0 — fondations techniques). Aucune boutique, aucun prix et
            aucune commande ne sont disponibles sur ce site.
          </p>
        </div>
      </Container>
    </main>
  );
}
