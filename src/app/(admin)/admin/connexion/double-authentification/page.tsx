import type { Metadata, Route } from "next";
import { redirect } from "next/navigation";

import { MfaPanel } from "@/components/admin/mfa-panel";
import { Logo } from "@/components/brand/logo";
import { safeAdminPath } from "@/features/staff/redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { readSupabaseIdentity, staffLoginAvailability } from "@/server/auth/staff";

export const metadata: Metadata = { title: "Double authentification" };

/** Deuxième étape de connexion (D-058) : code d'une application d'authentification. */
export default async function MfaPage({
  searchParams,
}: {
  searchParams: Promise<{ suite?: string | string[] }>;
}) {
  const { suite } = await searchParams;
  const next = safeAdminPath(Array.isArray(suite) ? suite[0] : suite);
  if (staffLoginAvailability() !== "supabase") redirect("/admin/connexion");
  const identity = await readSupabaseIdentity();
  if (!identity) redirect(`/admin/connexion?suite=${encodeURIComponent(next)}` as Route);
  if (identity.aal2) redirect(next as Route);

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.mfa.listFactors();
  const enrolled = (data?.totp ?? []).length > 0;

  return (
    <main
      id="contenu"
      tabIndex={-1}
      className="flex min-h-dvh flex-col justify-center px-5 py-10 outline-none sm:px-10"
    >
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-8">
          <Logo context="header-mobile" />
        </div>
        <h1 className="font-display text-3xl font-medium text-fg">Double authentification</h1>
        <p className="mt-2 text-sm text-fg-muted">
          {enrolled
            ? "Saisissez le code à 6 chiffres affiché par votre application d'authentification."
            : "Première connexion : associez une application d'authentification (Google Authenticator, Microsoft Authenticator, 2FAS…) à votre compte."}
        </p>
        <div className="mt-8">
          <MfaPanel next={next} enrolled={enrolled} />
        </div>
      </div>
    </main>
  );
}
