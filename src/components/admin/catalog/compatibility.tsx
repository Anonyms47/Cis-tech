"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveDeviceAction, setCompatibilityAction } from "@/features/catalog/admin-actions";

import { FormMessage, SelectField, TextArea } from "./fields";

/**
 * Compatibilité appareils (D-054) : confirmé ou incompatible, avec la vérification décrite ;
 * retirer une ligne revient à « inconnu ». Rien n'est déduit (ni de la connectique, ni du nom).
 */

interface ProductRef {
  productId: string;
  slug: string;
  version: number;
}

export interface CompatibilityItem {
  deviceId: string;
  device: string;
  status: "confirmed" | "incompatible" | "unknown";
  basis: "vendor_listing" | "staff_verified";
  evidence: string;
  isDemo: boolean;
}

export interface DeviceOption {
  id: string;
  name: string;
  family: string | null;
  isDemo: boolean;
}

const STATUS_LABEL: Record<CompatibilityItem["status"], string> = {
  confirmed: "Compatible",
  incompatible: "Non compatible",
  unknown: "Inconnu",
};

/** Liste des compatibilités d'un produit, avec retrait des lignes que l'équipe peut modifier. */
export function CompatibilityList({
  product,
  rows,
  editable,
  sourceLocked,
}: {
  product: ProductRef;
  rows: readonly CompatibilityItem[];
  editable: boolean;
  /** Démonstration : les déclarations relevées sur le site officiel restent intouchables. */
  sourceLocked: boolean;
}) {
  if (rows.length === 0) {
    return (
      <p className="text-sm text-fg-muted">
        Aucune compatibilité connue : la boutique n&apos;affiche rien et ne déduit rien.
      </p>
    );
  }
  return (
    <ul className="flex flex-col divide-y divide-line">
      {rows.map((row) => (
        <li key={row.deviceId} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-fg">{row.device}</span>
              <Badge tone={row.status === "confirmed" ? "success" : "neutral"}>
                {STATUS_LABEL[row.status]}
              </Badge>
              {row.isDemo ? <Badge tone="demo">[DÉMO]</Badge> : null}
            </div>
            <p className="text-sm text-fg-muted">
              {/* La preuve relevée dit déjà « déclaration du vendeur, non testée ». */}
              {row.basis === "staff_verified"
                ? `Vérifiée par l'équipe — ${row.evidence}`
                : row.evidence}
            </p>
          </div>
          {editable && !(sourceLocked && !row.isDemo) ? (
            <RemoveCompatibility product={product} row={row} />
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function RemoveCompatibility({ product, row }: { product: ProductRef; row: CompatibilityItem }) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col gap-2 sm:items-end">
      <Button
        type="button"
        variant="ghost"
        loading={pending}
        onClick={() => {
          setMessage(null);
          startTransition(async () => {
            const result = await setCompatibilityAction({
              ...product,
              deviceId: row.deviceId,
              status: null,
              evidence: null,
            });
            if (!result.ok) setMessage(result.message);
            router.refresh();
          });
        }}
      >
        Retirer<span className="sr-only"> la compatibilité {row.device}</span>
      </Button>
      <FormMessage message={message} />
    </div>
  );
}

/** Enregistrer une vérification : modèle, résultat, et comment elle a été faite. */
export function CompatibilityForm({
  product,
  devices,
  lockedDeviceIds,
}: {
  product: ProductRef;
  devices: readonly DeviceOption[];
  /** Modèles portant une déclaration relevée, non modifiable en démonstration. */
  lockedDeviceIds: readonly string[];
}) {
  const router = useRouter();
  const [deviceId, setDeviceId] = useState("");
  const [status, setStatus] = useState<"confirmed" | "incompatible">("confirmed");
  const [evidence, setEvidence] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const choices = devices.filter((d) => !lockedDeviceIds.includes(d.id));

  if (devices.length === 0) {
    return (
      <p className="text-sm text-fg-muted">
        Aucun modèle d&apos;appareil : créez-en un dans « Gérer les appareils ».
      </p>
    );
  }

  return (
    <form
      noValidate
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setErrors({});
        setMessage(null);
        setNotice(null);
        startTransition(async () => {
          const result = await setCompatibilityAction({
            ...product,
            deviceId,
            status,
            evidence: evidence.trim() === "" ? null : evidence,
          });
          if (result.ok) {
            setDeviceId("");
            setEvidence("");
            setNotice("Vérification enregistrée.");
            router.refresh();
            return;
          }
          setErrors(result.fieldErrors ?? {});
          if (!result.fieldErrors) setMessage(result.message);
          if (result.conflict) router.refresh();
        });
      }}
    >
      <SelectField
        label="Modèle d'appareil"
        value={deviceId}
        onChange={(event) => setDeviceId(event.target.value)}
        error={errors.deviceId}
        hint={
          lockedDeviceIds.length > 0
            ? "Les modèles déjà déclarés par le vendeur ne sont pas proposés en démonstration."
            : undefined
        }
      >
        <option value="">Choisir…</option>
        {choices.map((device) => (
          <option key={device.id} value={device.id}>
            {device.family ? `${device.family} — ` : ""}
            {device.name}
            {device.isDemo ? " [DÉMO]" : ""}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Résultat de la vérification"
        value={status}
        onChange={(event) =>
          setStatus(event.target.value === "incompatible" ? "incompatible" : "confirmed")
        }
        error={errors.status}
      >
        <option value="confirmed">Compatible</option>
        <option value="incompatible">Non compatible</option>
      </SelectField>
      <TextArea
        label="Comment l'avez-vous vérifié ?"
        hint="Visible en boutique. Exemple : essai en magasin sur l'appareil. La connectique seule ne suffit pas."
        rows={3}
        maxLength={300}
        value={evidence}
        onChange={(event) => setEvidence(event.target.value)}
        error={errors.evidence}
      />
      <FormMessage message={message} />
      <FormMessage message={notice} tone="success" />
      <div>
        <Button type="submit" variant="secondary" loading={pending}>
          Enregistrer la vérification
        </Button>
      </div>
    </form>
  );
}

/** Création d'un modèle d'appareil (fictif en démonstration). */
export function DeviceCreateForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [family, setFamily] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      noValidate
      className="flex flex-col gap-3 sm:flex-row sm:items-start"
      onSubmit={(event) => {
        event.preventDefault();
        setErrors({});
        setNotice(null);
        startTransition(async () => {
          const result = await saveDeviceAction({ deviceId: null, name, family });
          if (result.ok) {
            setName("");
            setFamily("");
            setNotice(result.isDemo ? "Modèle créé (fictif, démonstration)." : "Modèle créé.");
            router.refresh();
            return;
          }
          setErrors(result.fieldErrors ?? { name: result.message });
        });
      }}
    >
      <div className="sm:w-72">
        <Input
          label="Nom du nouveau modèle"
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
          error={errors.name}
        />
      </div>
      <div className="sm:w-56">
        <Input
          label="Famille (facultatif)"
          value={family}
          maxLength={60}
          onChange={(event) => setFamily(event.target.value)}
          error={errors.family}
        />
      </div>
      <div className="sm:pt-7">
        <Button type="submit" loading={pending}>
          Créer le modèle
        </Button>
      </div>
      {notice ? (
        <p role="status" className="text-sm font-medium text-success sm:pt-9">
          {notice}
        </p>
      ) : null}
    </form>
  );
}

/** Un modèle : renommer (les modèles relevés gardent leur nom en démonstration). */
export function DeviceRowEditor({
  device,
}: {
  device: {
    id: string;
    name: string;
    family: string | null;
    isDemo: boolean;
    productCount: number;
  };
}) {
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState(device.name);
  const [error, setError] = useState<string | undefined>(undefined);
  const [pending, startTransition] = useTransition();

  return (
    <form
      noValidate
      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start"
      onSubmit={(event) => {
        event.preventDefault();
        setError(undefined);
        startTransition(async () => {
          const result = await saveDeviceAction({
            deviceId: device.id,
            name,
            family: device.family,
          });
          if (!result.ok) setError(result.fieldErrors?.name ?? result.message);
          router.refresh();
        });
      }}
    >
      <div className="min-w-0 flex-1 sm:max-w-xl">
        <Input
          id={id}
          label={`Nom du modèle ${device.name}`}
          hideLabel
          value={name}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
          error={error}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:min-h-11">
        {device.family ? <Badge tone="neutral">{device.family}</Badge> : null}
        {device.isDemo ? <Badge tone="demo">[DÉMO]</Badge> : null}
        <span className="text-sm text-fg-muted">
          {device.productCount} produit{device.productCount > 1 ? "s" : ""}
        </span>
      </div>
      <div className="sm:ml-auto">
        <Button type="submit" variant="secondary" loading={pending} disabled={name === device.name}>
          Renommer<span className="sr-only"> {device.name}</span>
        </Button>
      </div>
    </form>
  );
}
