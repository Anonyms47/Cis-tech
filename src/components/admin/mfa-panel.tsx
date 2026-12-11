"use client";

import Image from "next/image";
import { useActionState, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  enrollTotpAction,
  verifyTotpAction,
  type EnrollResult,
  type VerifyState,
} from "@/features/staff/mfa-actions";

const initial: VerifyState = { status: "idle" };

/** Inscription (QR code + clé) puis saisie du code ; ou saisie directe si déjà inscrit. */
export function MfaPanel({ next, enrolled }: { next: string; enrolled: boolean }) {
  const [enrollment, setEnrollment] = useState<Extract<EnrollResult, { ok: true }> | null>(null);
  const [enrollError, setEnrollError] = useState<string | null>(null);
  const [starting, startEnroll] = useTransition();
  const [state, action, pending] = useActionState(verifyTotpAction, initial);
  const error = state.status === "error" ? state.message : undefined;

  if (!enrolled && !enrollment) {
    return (
      <div className="flex flex-col gap-4">
        {enrollError ? (
          <p
            role="alert"
            className="rounded-md bg-danger-bg px-3 py-2.5 text-sm font-medium text-danger"
          >
            {enrollError}
          </p>
        ) : null}
        <Button
          type="button"
          size="lg"
          loading={starting}
          className="w-full"
          onClick={() =>
            startEnroll(async () => {
              const result = await enrollTotpAction();
              if (result.ok) setEnrollment(result);
              else setEnrollError(result.message);
            })
          }
        >
          Configurer l&apos;application
        </Button>
      </div>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="suite" value={next} />
      {enrollment ? (
        <>
          <input type="hidden" name="factorId" value={enrollment.factorId} />
          <div className="flex flex-col items-center gap-3 rounded-md border border-line p-4">
            {/* QR code SVG fourni par Supabase Auth (data URI, autorisé par la CSP). */}
            <Image
              unoptimized
              src={enrollment.qrCode}
              alt="QR code à scanner avec votre application d'authentification"
              width={180}
              height={180}
              className="size-44 bg-white p-2"
            />
            <p className="text-center text-xs text-fg-muted">
              Impossible de scanner ? Saisissez cette clé dans l&apos;application :
            </p>
            <code className="font-mono text-sm break-all text-fg" data-testid="mfa-secret">
              {enrollment.secret}
            </code>
          </div>
        </>
      ) : null}
      <Input
        label="Code à 6 chiffres"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        aria-describedby={error ? "mfa-error" : undefined}
      />
      {error ? (
        <p
          id="mfa-error"
          role="alert"
          className="rounded-md bg-danger-bg px-3 py-2.5 text-sm font-medium text-danger"
        >
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={pending} className="w-full">
        Valider
      </Button>
    </form>
  );
}
