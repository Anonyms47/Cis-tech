import type { Metadata, Route } from "next";
import { redirect } from "next/navigation";

import { LoginForm } from "@/components/admin/login-form";
import { Logo } from "@/components/brand/logo";
import { getServerEnv } from "@/config/env.server";
import { safeAdminPath } from "@/features/staff/redirect";
import { getStaffSession, staffLoginAvailability } from "@/server/auth/staff";

export const metadata: Metadata = { title: "Connexion de l'équipe" };

const DEMO_ACCOUNTS = [
  { email: "direction@demo.cis-tech.invalid", role: "Direction — tous les droits" },
  { email: "gestion@demo.cis-tech.invalid", role: "Gestion — commandes, stock, catalogue" },
  { email: "commandes@demo.cis-tech.invalid", role: "Commandes — traitement des commandes" },
  { email: "catalogue@demo.cis-tech.invalid", role: "Catalogue — fiches et médias" },
  { email: "service-client@demo.cis-tech.invalid", role: "Service client — lecture, garanties" },
] as const;

export default async function StaffLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ suite?: string | string[] }>;
}) {
  const { suite } = await searchParams;
  const next = safeAdminPath(Array.isArray(suite) ? suite[0] : suite);
  if (await getStaffSession()) redirect(next as Route);

  const availability = staffLoginAvailability();
  const demo = getServerEnv().DEMO_MODE;

  return (
    <main
      id="contenu"
      tabIndex={-1}
      className="grid min-h-dvh outline-none lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]"
    >
      <section
        data-surface="dark"
        className="relative hidden flex-col justify-between overflow-hidden bg-background p-12 text-fg lg:flex"
      >
        <Logo context="header-desktop" />
        <div className="max-w-md">
          <p className="font-display text-sm tracking-[0.18em] text-fg-muted uppercase">
            CIS Control
          </p>
          <p className="mt-4 font-display text-4xl leading-tight font-medium text-balance">
            Les commandes, le stock et le catalogue, au même endroit.
          </p>
        </div>
        <p className="text-sm text-fg-muted">
          Console réservée à l&apos;équipe. Chaque action est vérifiée côté serveur et journalisée.
        </p>
      </section>

      <section className="flex flex-col justify-center px-5 py-10 sm:px-10">
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo context="header-mobile" />
          </div>
          <h1 className="font-display text-3xl font-medium text-fg">Connexion de l&apos;équipe</h1>

          {availability === "demo" ? (
            <>
              <p className="mt-2 mb-8 text-fg-muted">
                Comptes de démonstration fictifs. Le mot de passe est défini dans
                l&apos;environnement local (<code className="text-sm">DEMO_STAFF_PASSWORD</code>),
                jamais dans le code.
              </p>
              <LoginForm next={next} />
              {demo ? (
                <details className="mt-8 rounded-lg border border-line p-4 text-sm">
                  <summary className="min-h-11 cursor-pointer content-center font-medium text-fg">
                    Comptes fictifs disponibles
                  </summary>
                  <ul className="mt-3 flex flex-col gap-3">
                    {DEMO_ACCOUNTS.map((account) => (
                      <li key={account.email}>
                        <span className="block font-mono text-[0.8125rem] break-all text-fg">
                          {account.email}
                        </span>
                        <span className="text-fg-muted">{account.role}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </>
          ) : availability === "supabase" ? (
            <p role="status" className="mt-4 rounded-md bg-warning-bg px-4 py-3 text-sm text-fg">
              Supabase est configuré : la connexion passe par Supabase Auth. Son formulaire sera
              branché avec le projet Supabase réel (blocage BL-01) ; aucune connexion de secours
              n&apos;est proposée.
            </p>
          ) : (
            <p role="status" className="mt-4 rounded-md bg-warning-bg px-4 py-3 text-sm text-fg">
              Aucune méthode de connexion n&apos;est configurée dans cet environnement. Consultez
              docs/ENVIRONMENTS.md (base de données, secret de session, mot de passe de
              démonstration).
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
