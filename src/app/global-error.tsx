"use client";

/** Dernier recours (erreur dans le layout racine) : HTML minimal, sans dépendance. */
export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="fr">
      <body
        style={{
          fontFamily: "system-ui, sans-serif",
          padding: "3rem 1.5rem",
          maxWidth: 640,
          margin: "0 auto",
        }}
      >
        <h1>Une erreur est survenue</h1>
        <p>Le service est momentanément indisponible. Veuillez réessayer.</p>
        <button type="button" onClick={reset} style={{ minHeight: 44, padding: "0 1.25rem" }}>
          Réessayer
        </button>
      </body>
    </html>
  );
}
