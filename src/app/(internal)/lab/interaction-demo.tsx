"use client";

import { Heart, Minus, Plus, ShoppingBag } from "lucide-react";
import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Input } from "@/components/ui/input";

import { checkPhoneAction, type PhoneCheckState } from "./actions";

const initialState: PhoneCheckState = { status: "idle", message: "" };

export function InteractionDemo() {
  const [loading, setLoading] = useState(false);
  const [liked, setLiked] = useState(false);
  const [state, formAction, pending] = useActionState(checkPhoneAction, initialState);

  return (
    <div className="grid gap-10 md:grid-cols-2">
      <div className="flex flex-col gap-4">
        <h3 className="text-lg font-semibold">États des boutons</h3>
        <div className="flex flex-wrap gap-3">
          <Button>Principal</Button>
          <Button variant="secondary">Secondaire</Button>
          <Button variant="ghost">Discret</Button>
          <Button variant="danger">Danger</Button>
          <Button disabled>Désactivé</Button>
          <Button
            loading={loading}
            leadingIcon={<ShoppingBag aria-hidden="true" className="size-4" />}
            onClick={() => {
              setLoading(true);
              window.setTimeout(() => setLoading(false), 1500);
            }}
          >
            {loading ? "Traitement…" : "Charger"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <IconButton label="Diminuer la quantité" icon={<Minus />} />
          <IconButton label="Augmenter la quantité" icon={<Plus />} />
          <IconButton
            label={liked ? "Retirer des favoris" : "Ajouter aux favoris"}
            aria-pressed={liked}
            icon={<Heart fill={liked ? "currentColor" : "none"} />}
            onClick={() => setLiked((v) => !v)}
          />
          <IconButton label="Panier" variant="solid" icon={<ShoppingBag />} />
        </div>
      </div>

      <form action={formAction} className="flex flex-col gap-4" noValidate>
        <h3 className="text-lg font-semibold">Validation serveur (téléphone +221)</h3>
        <Input
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          label="Numéro de téléphone"
          hint="Ex. 77 123 45 67 — vérifié côté serveur, rien n'est enregistré."
          error={state.status === "invalid" ? state.message : undefined}
        />
        <div className="flex items-center gap-4">
          <Button type="submit" variant="secondary" loading={pending}>
            Vérifier
          </Button>
          <p
            role="status"
            aria-live="polite"
            className="text-sm font-medium text-success"
            data-testid="phone-result"
          >
            {state.status === "valid" ? state.message : ""}
          </p>
        </div>
      </form>
    </div>
  );
}
