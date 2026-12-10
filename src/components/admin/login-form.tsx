"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { staffLoginAction, type LoginState } from "@/features/staff/actions";

const initial: LoginState = { status: "idle" };

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(staffLoginAction, initial);
  const error = state.status === "error" ? state.message : undefined;

  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <input type="hidden" name="suite" value={next} />
      <Input
        label="Adresse e-mail professionnelle"
        name="email"
        type="email"
        autoComplete="username"
        inputMode="email"
        required
        defaultValue={state.status === "error" ? state.email : ""}
        aria-describedby={error ? "login-error" : undefined}
      />
      <Input
        label="Mot de passe"
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
      {error ? (
        <p
          id="login-error"
          role="alert"
          className="rounded-md bg-danger-bg px-3 py-2.5 text-sm font-medium text-danger"
        >
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" loading={pending} className="w-full">
        Se connecter
      </Button>
    </form>
  );
}
