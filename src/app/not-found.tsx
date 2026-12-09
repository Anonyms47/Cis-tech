import { ButtonLink } from "@/components/ui/button";
import { Container } from "@/components/layout/container";

export default function NotFound() {
  return (
    <main id="contenu" tabIndex={-1} className="py-24">
      <Container size="prose" className="flex flex-col items-start gap-6">
        <p className="text-sm font-semibold tracking-wide text-fg-muted uppercase">Erreur 404</p>
        <h1 className="text-3xl font-semibold">Page introuvable</h1>
        <p className="text-fg-muted">
          La page demandée n&apos;existe pas ou n&apos;est plus disponible.
        </p>
        <ButtonLink href="/">Retour à l&apos;accueil</ButtonLink>
      </Container>
    </main>
  );
}
