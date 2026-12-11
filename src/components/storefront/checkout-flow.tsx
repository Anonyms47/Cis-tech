"use client";

import { ArrowLeft, Check, LocateFixed, ShieldAlert, Wand2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import { ProductImageFallback } from "@/components/commerce/product-image-fallback";
import { ProductPhoto } from "@/components/commerce/product-photo";
import { Button, buttonStyles } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { clearCart, useCart, useCartHydrated } from "@/features/cart/store";
import type { CartLineInput } from "@/features/cart/types";
import { useCartQuote } from "@/features/cart/use-quote";
import { placeOrderAction } from "@/features/checkout/actions";
import {
  PAYMENT_METHODS,
  type CheckoutFieldErrors,
  type CheckoutInput,
  type PaymentMethodValue,
} from "@/features/checkout/schema";
import { addXof, formatXof, toXof } from "@/lib/commerce/money";
import { cn } from "@/lib/utils/cn";

export interface CheckoutZone {
  id: string;
  name: string;
  districts: string[];
  fee: number | null;
  estimatedDelay: string | null;
}

type Step = 1 | 2 | 3;
type Gps = { lat: number; lng: number; accuracy: number };

interface FormState {
  name: string;
  phone: string;
  email: string;
  zoneId: string;
  district: string;
  landmark: string;
  secondaryPhone: string;
  instructions: string;
  note: string;
  paymentMethod: PaymentMethodValue;
}

const EMPTY: FormState = {
  name: "",
  phone: "",
  email: "",
  zoneId: "",
  district: "",
  landmark: "",
  secondaryPhone: "",
  instructions: "",
  note: "",
  paymentMethod: "cash_on_delivery",
};

const DRAFT_KEY = "cis.checkout.draft.v1";
const ATTEMPT_KEY = "cis.checkout.key.v1";

const STEPS = [
  { step: 1, label: "Coordonnées" },
  { step: 2, label: "Livraison" },
  { step: 3, label: "Récapitulatif" },
] as const;

const STEP_OF_FIELD: Record<string, Step> = {
  "contact.name": 1,
  "contact.phone": 1,
  "contact.email": 1,
  "delivery.zoneId": 2,
  "delivery.district": 2,
  "delivery.landmark": 2,
  "delivery.secondaryPhone": 2,
};

/** Contrôle rapide côté navigateur (confort) ; la validation qui fait foi est serveur. */
function looksLikeSenegalMobile(value: string): boolean {
  const digits = value.replace(/[\s.-]/g, "").replace(/^(\+221|00221)/, "");
  return /^7\d{8}$/.test(digits);
}

function validateStep(step: Step, form: FormState): CheckoutFieldErrors {
  const errors: CheckoutFieldErrors = {};
  if (step === 1) {
    if (form.name.trim().length < 2)
      errors["contact.name"] = "Indique ton nom (2 caractères minimum).";
    if (!looksLikeSenegalMobile(form.phone))
      errors["contact.phone"] = "Indique un mobile sénégalais, par exemple 77 123 45 67.";
    if (form.email.trim() !== "" && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim()))
      errors["contact.email"] = "Cette adresse e-mail n'est pas valide.";
  }
  if (step === 2) {
    if (!form.zoneId) errors["delivery.zoneId"] = "Choisis une zone de livraison.";
    if (form.district.trim().length < 2) errors["delivery.district"] = "Indique ton quartier.";
    if (form.landmark.trim().length < 3)
      errors["delivery.landmark"] = "Indique un point de repère pour le livreur.";
    if (form.secondaryPhone.trim() !== "" && !looksLikeSenegalMobile(form.secondaryPhone))
      errors["delivery.secondaryPhone"] = "Ce numéro n'est pas un mobile sénégalais.";
  }
  return errors;
}

function readDraft(): FormState {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return EMPTY;
    const draft = { ...EMPTY };
    for (const key of Object.keys(EMPTY) as (keyof FormState)[]) {
      const value = (parsed as Record<string, unknown>)[key];
      if (typeof value === "string" && value.length <= 500)
        (draft as Record<string, string>)[key] = value;
    }
    draft.paymentMethod = "cash_on_delivery";
    return draft;
  } catch {
    return EMPTY;
  }
}

/** Clé d'idempotence conservée le temps de la tentative : un nouvel envoi après une coupure
 *  réseau retrouve la même commande au lieu d'en créer une seconde. */
function attemptKey(renew = false): string {
  const existing = window.sessionStorage.getItem(ATTEMPT_KEY);
  if (existing && !renew) return existing;
  const key = crypto.randomUUID();
  window.sessionStorage.setItem(ATTEMPT_KEY, key);
  return key;
}

const DEMO_IDENTITY: Partial<FormState> = {
  name: "[DÉMO] Client fictif",
  phone: "77 000 00 00",
  email: "",
  district: "Plateau",
  landmark: "[DÉMO] Repère fictif, ne pas livrer",
  instructions: "",
};

export function CheckoutFlow({
  zones,
  direct,
  demo,
}: {
  zones: CheckoutZone[];
  direct: CartLineInput | null;
  demo: boolean;
}) {
  const router = useRouter();
  const cart = useCart();
  const hydrated = useCartHydrated();
  const lines = direct ? [direct] : cart;
  const ready = direct ? true : hydrated;
  const { quote, lastQuote, pending, error: quoteError, retry } = useCartQuote(lines, ready);

  const [step, setStep] = useState<Step>(1);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [gps, setGps] = useState<Gps | null>(null);
  const [gpsState, setGpsState] = useState<"idle" | "locating" | "denied" | "unavailable">("idle");
  const [errors, setErrors] = useState<CheckoutFieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ tone: "danger" | "warning"; text: string } | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const formId = useId();

  // Brouillon restauré après rechargement (session du navigateur uniquement).
  useEffect(() => {
    const draft = readDraft();
    if (draft !== EMPTY) window.setTimeout(() => setForm(draft), 0);
  }, []);
  useEffect(() => {
    if (form === EMPTY) return;
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(form));
  }, [form]);

  // Focus sur le titre de l'étape à chaque changement (lecteurs d'écran, clavier).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const zone = zones.find((z) => z.id === form.zoneId) ?? null;
  const shown = quote ?? lastQuote;
  const subtotal = shown?.subtotal ?? toXof(0);
  const fee = zone?.fee ?? null;
  const total = fee === null ? subtotal : addXof(subtotal, toXof(fee));

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function next(event: FormEvent) {
    event.preventDefault();
    const stepErrors = validateStep(step, form);
    setErrors(stepErrors);
    if (Object.keys(stepErrors).length > 0) {
      focusFirstError(stepErrors);
      return;
    }
    if (step < 3) setStep((step + 1) as Step);
    else void submit();
  }

  function focusFirstError(fieldErrors: CheckoutFieldErrors) {
    const first = Object.keys(fieldErrors)[0];
    if (!first) return;
    window.setTimeout(() => document.getElementById(`${formId}-${first}`)?.focus(), 0);
  }

  function locate() {
    if (!("geolocation" in navigator)) {
      setGpsState("unavailable");
      return;
    }
    setGpsState("locating");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude, accuracy } = position.coords;
        if (latitude < 12 || latitude > 17 || longitude < -18 || longitude > -11) {
          setGpsState("unavailable");
          return;
        }
        setGps({ lat: latitude, lng: longitude, accuracy: Math.min(10_000, Math.round(accuracy)) });
        setGpsState("idle");
      },
      () => setGpsState("denied"),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  }

  async function submit() {
    if (!quote || pending || !quote.orderable) return;
    setSubmitting(true);
    setNotice(null);
    const input: CheckoutInput = {
      idempotencyKey: attemptKey(),
      lines,
      expectedSubtotal: quote.subtotal,
      contact: { name: form.name, phone: form.phone, email: form.email },
      delivery: {
        zoneId: form.zoneId,
        district: form.district,
        landmark: form.landmark,
        instructions: form.instructions,
        secondaryPhone: form.secondaryPhone,
        ...(gps ? { gps } : {}),
      },
      paymentMethod: form.paymentMethod,
      note: form.note,
      mode: direct ? "direct" : "cart",
    };
    try {
      const result = await placeOrderAction(input);
      if (result.ok) {
        if (!direct) clearCart();
        window.sessionStorage.removeItem(ATTEMPT_KEY);
        window.sessionStorage.removeItem(DRAFT_KEY);
        router.replace(
          `/confirmation?commande=${encodeURIComponent(result.orderNumber)}&jeton=${encodeURIComponent(result.token)}`,
        );
        return;
      }
      if (result.reason === "validation" && result.fieldErrors) {
        setErrors(result.fieldErrors);
        const firstStep = Object.keys(result.fieldErrors)
          .map((key) => STEP_OF_FIELD[key])
          .filter((value): value is Step => value !== undefined)
          .sort()[0];
        if (firstStep) setStep(firstStep);
        focusFirstError(result.fieldErrors);
      }
      // Contenu ou prix modifiés : nouvelle clé, le client revoit puis confirme à nouveau.
      if (result.reason === "price_changed" || result.reason === "payload_changed") {
        attemptKey(true);
        retry();
      }
      if (result.reason === "unavailable") retry();
      setNotice({
        tone: result.reason === "price_changed" ? "warning" : "danger",
        text: result.message,
      });
    } catch {
      setNotice({
        tone: "danger",
        text: "Connexion interrompue. Réessaie : ta commande ne sera jamais enregistrée deux fois.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (ready && lines.length === 0) {
    return (
      <div className="chamfer flex flex-col items-start gap-4 bg-surface-muted p-8">
        <h2 className="font-display text-2xl font-semibold">
          Rien à commander pour l&apos;instant
        </h2>
        <p className="text-fg-muted">Ton panier est vide.</p>
        <Link href="/boutique" className={buttonStyles({})}>
          Voir la boutique
        </Link>
      </div>
    );
  }

  const fieldId = (name: string) => `${formId}-${name}`;

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-14">
      <div className="flex flex-col gap-8">
        <Stepper step={step} onBack={(target) => setStep(target)} />

        {demo ? (
          <div className="flex flex-col gap-3 border-l-2 border-warning bg-surface-muted p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="flex gap-2">
              <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning" />
              <span>
                <strong className="font-semibold">Démonstration.</strong> N&apos;indique pas tes
                vraies coordonnées : la commande est enregistrée comme fictive et n&apos;est
                transmise à personne.
              </span>
            </p>
            <button
              type="button"
              className={buttonStyles({ variant: "secondary", size: "sm", className: "shrink-0" })}
              onClick={() => {
                setForm((current) => ({
                  ...current,
                  ...DEMO_IDENTITY,
                  zoneId: current.zoneId || zones[0]?.id || "",
                }));
                setErrors({});
              }}
              data-testid="fill-demo"
            >
              <Wand2 aria-hidden="true" className="size-4" />
              Données fictives
            </button>
          </div>
        ) : null}

        <form
          onSubmit={next}
          noValidate
          className="flex flex-col gap-6"
          aria-labelledby={`${formId}-title`}
        >
          <h2
            id={`${formId}-title`}
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-2xl font-semibold tracking-tight outline-none"
          >
            {STEPS[step - 1]?.label}
          </h2>

          {step === 1 ? (
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Input
                  id={fieldId("contact.name")}
                  label="Nom complet"
                  autoComplete="name"
                  required
                  value={form.name}
                  onChange={(e) => update("name", e.target.value)}
                  error={errors["contact.name"]}
                  maxLength={120}
                />
              </div>
              <Input
                id={fieldId("contact.phone")}
                label="Téléphone mobile"
                hint="Numéro sénégalais (+221). Le livreur t'appellera sur ce numéro."
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="77 123 45 67"
                required
                value={form.phone}
                onChange={(e) => update("phone", e.target.value)}
                error={errors["contact.phone"]}
                maxLength={25}
              />
              <Input
                id={fieldId("contact.email")}
                label="E-mail (facultatif)"
                hint="Uniquement pour recevoir le récapitulatif."
                type="email"
                inputMode="email"
                autoComplete="email"
                value={form.email}
                onChange={(e) => update("email", e.target.value)}
                error={errors["contact.email"]}
                maxLength={160}
              />
            </div>
          ) : null}

          {step === 2 ? (
            <div className="grid gap-5 sm:grid-cols-2">
              <Field
                id={fieldId("delivery.zoneId")}
                label="Zone de livraison"
                required
                error={errors["delivery.zoneId"]}
                hint={
                  zone
                    ? `${zone.fee === null ? "Frais à confirmer" : zone.fee === 0 ? "Livraison offerte" : `Frais : ${formatXof(toXof(zone.fee))}`}${zone.estimatedDelay ? ` · ${zone.estimatedDelay}` : ""}`
                    : demo
                      ? "Les zones et tarifs affichés sont fictifs dans cette démonstration."
                      : "Choisis ta zone : les frais et délais s'affichent ici."
                }
              >
                {(props) => (
                  <select
                    {...props}
                    value={form.zoneId}
                    onChange={(e) => update("zoneId", e.target.value)}
                    className={cn(
                      "h-11 w-full rounded-md border bg-surface px-3 text-base text-fg",
                      errors["delivery.zoneId"] ? "border-danger" : "border-line-strong",
                    )}
                  >
                    <option value="">Choisir…</option>
                    {zones.map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
              <div>
                <Input
                  id={fieldId("delivery.district")}
                  label="Quartier"
                  autoComplete="address-level3"
                  list={`${formId}-districts`}
                  required
                  value={form.district}
                  onChange={(e) => update("district", e.target.value)}
                  error={errors["delivery.district"]}
                  maxLength={120}
                />
                <datalist id={`${formId}-districts`}>
                  {(zone?.districts ?? zones.flatMap((z) => z.districts)).map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>
              <div className="sm:col-span-2">
                <Input
                  id={fieldId("delivery.landmark")}
                  label="Point de repère"
                  hint="Ex. : près de la pharmacie, immeuble bleu, 2e étage."
                  required
                  value={form.landmark}
                  onChange={(e) => update("landmark", e.target.value)}
                  error={errors["delivery.landmark"]}
                  maxLength={250}
                />
              </div>
              <Input
                id={fieldId("delivery.secondaryPhone")}
                label="Second téléphone (facultatif)"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={form.secondaryPhone}
                onChange={(e) => update("secondaryPhone", e.target.value)}
                error={errors["delivery.secondaryPhone"]}
                maxLength={25}
              />
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Position (facultatif)</span>
                {gps ? (
                  <div className="flex min-h-11 items-center justify-between gap-3 rounded-md border border-line-strong px-3 text-sm">
                    <span className="flex items-center gap-2">
                      <Check aria-hidden="true" className="size-4 text-success" />
                      Position ajoutée (± {gps.accuracy} m)
                    </span>
                    <button
                      type="button"
                      className="min-h-11 font-semibold underline"
                      onClick={() => setGps(null)}
                    >
                      Retirer
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={locate}
                    disabled={gpsState === "locating"}
                    className={buttonStyles({ variant: "secondary", className: "justify-start" })}
                  >
                    <LocateFixed aria-hidden="true" className="size-4" />
                    {gpsState === "locating" ? "Localisation…" : "Partager ma position"}
                  </button>
                )}
                <p className="text-sm text-fg-muted" aria-live="polite">
                  {gpsState === "denied"
                    ? "Position refusée : le point de repère suffit."
                    : gpsState === "unavailable"
                      ? "Position indisponible ou hors du Sénégal."
                      : "Utilisée seulement pour cette livraison."}
                </p>
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <label htmlFor={fieldId("delivery.instructions")} className="text-sm font-medium">
                  Instructions pour le livreur (facultatif)
                </label>
                <textarea
                  id={fieldId("delivery.instructions")}
                  rows={3}
                  maxLength={500}
                  value={form.instructions}
                  onChange={(e) => update("instructions", e.target.value)}
                  className="w-full rounded-md border border-line-strong bg-surface px-3 py-2.5 text-base"
                />
              </div>
            </div>
          ) : null}

          {step === 3 ? (
            <div className="flex flex-col gap-6">
              <dl className="grid gap-4 border-y border-line py-5 text-sm sm:grid-cols-2">
                <Recap label="Contact" onEdit={() => setStep(1)}>
                  {form.name}
                  <br />
                  {form.phone}
                  {form.email ? (
                    <>
                      <br />
                      {form.email}
                    </>
                  ) : null}
                </Recap>
                <Recap label="Livraison" onEdit={() => setStep(2)}>
                  {zone?.name}
                  <br />
                  {form.district} · {form.landmark}
                  {gps ? (
                    <>
                      <br />
                      Position partagée
                    </>
                  ) : null}
                </Recap>
              </dl>
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-3 text-sm font-semibold">Paiement</legend>
                {PAYMENT_METHODS.map((method) => (
                  <label
                    key={method.value}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-fg p-4"
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={method.value}
                      checked={form.paymentMethod === method.value}
                      onChange={() => update("paymentMethod", method.value)}
                      className="size-4 accent-[var(--color-interactive)]"
                    />
                    <span className="flex flex-col">
                      <span className="font-medium">{method.label}</span>
                      <span className="text-sm text-fg-muted">
                        {demo
                          ? "Simulé : aucun encaissement."
                          : "Tu paies au livreur à la réception."}
                      </span>
                    </span>
                  </label>
                ))}
                <p className="text-sm text-fg-muted">
                  Wave et Orange Money seront proposés après ouverture des comptes marchands.
                </p>
              </fieldset>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={fieldId("note")} className="text-sm font-medium">
                  Message pour la boutique (facultatif)
                </label>
                <textarea
                  id={fieldId("note")}
                  rows={2}
                  maxLength={500}
                  value={form.note}
                  onChange={(e) => update("note", e.target.value)}
                  className="w-full rounded-md border border-line-strong bg-surface px-3 py-2.5 text-base"
                />
              </div>
            </div>
          ) : null}

          <div aria-live="assertive">
            {notice ? (
              <p
                role="alert"
                className={cn(
                  "border-l-2 bg-surface-muted p-4 text-sm font-medium",
                  notice.tone === "danger" ? "border-danger" : "border-warning",
                )}
              >
                {notice.text}
              </p>
            ) : null}
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            {step > 1 ? (
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-2 text-sm font-medium"
                onClick={() => setStep((step - 1) as Step)}
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                Étape précédente
              </button>
            ) : (
              <Link
                href={direct ? "/boutique" : "/panier"}
                className="inline-flex min-h-11 items-center gap-2 text-sm font-medium"
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                {direct ? "Retour à la boutique" : "Retour au panier"}
              </Link>
            )}
            <Button
              type="submit"
              size="lg"
              loading={submitting}
              disabled={step === 3 && (!quote || pending || !quote.orderable)}
              data-testid={step === 3 ? "confirm-order" : "next-step"}
            >
              {step === 3
                ? demo
                  ? "Confirmer la commande fictive"
                  : "Confirmer la commande"
                : "Continuer"}
            </Button>
          </div>
        </form>
      </div>

      <aside
        aria-labelledby={`${formId}-summary`}
        className="order-first lg:sticky lg:top-24 lg:order-none lg:self-start"
      >
        <details className="chamfer bg-surface-muted lg:hidden">
          <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 px-6 py-4 lg:hidden">
            <span className="font-semibold">Ma commande</span>
            <span className="tabular font-semibold">{shown ? formatXof(total) : "…"}</span>
          </summary>
          <OrderSummary
            id={`${formId}-summary`}
            quoteLines={shown?.lines ?? null}
            subtotal={subtotal}
            fee={fee}
            zoneChosen={zone !== null}
            total={total}
            pending={pending}
            error={quoteError}
            onRetry={retry}
          />
        </details>
        <div className="hidden lg:block">
          <OrderSummary
            id={`${formId}-summary-desktop`}
            quoteLines={shown?.lines ?? null}
            subtotal={subtotal}
            fee={fee}
            zoneChosen={zone !== null}
            total={total}
            pending={pending}
            error={quoteError}
            onRetry={retry}
            framed
          />
        </div>
      </aside>
    </div>
  );
}

function Stepper({ step, onBack }: { step: Step; onBack: (step: Step) => void }) {
  return (
    <nav aria-label="Étapes de la commande">
      <ol className="grid grid-cols-3 gap-2">
        {STEPS.map((item) => {
          const done = item.step < step;
          const current = item.step === step;
          const content = (
            <>
              <span
                className={cn(
                  "chamfer-sm grid size-7 shrink-0 place-items-center text-xs font-bold",
                  current || done
                    ? "bg-interactive text-on-interactive"
                    : "bg-surface-muted text-fg-muted",
                )}
                aria-hidden="true"
              >
                {done ? <Check className="size-3.5" /> : item.step}
              </span>
              <span className={cn("truncate", current ? "font-semibold text-fg" : "text-fg-muted")}>
                {item.label}
              </span>
              {done ? <span className="sr-only"> (terminée)</span> : null}
            </>
          );
          return (
            <li
              key={item.step}
              aria-current={current ? "step" : undefined}
              className={cn(
                "border-t-2 pt-3 text-sm",
                current || done ? "border-fg" : "border-line",
              )}
            >
              {done ? (
                <button
                  type="button"
                  onClick={() => onBack(item.step)}
                  className="flex min-h-11 w-full items-center gap-2 text-left"
                >
                  {content}
                </button>
              ) : (
                <span className="flex min-h-11 items-center gap-2">{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Recap({
  label,
  onEdit,
  children,
}: {
  label: string;
  onEdit: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="flex items-center justify-between gap-3 font-semibold">
        {label}
        <button
          type="button"
          onClick={onEdit}
          className="min-h-11 text-sm font-medium underline underline-offset-4"
        >
          Modifier<span className="sr-only"> : {label}</span>
        </button>
      </dt>
      <dd className="text-fg-muted">{children}</dd>
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  error,
  required,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string | undefined;
  required?: boolean;
  children: (props: {
    id: string;
    required?: boolean;
    "aria-invalid"?: true;
    "aria-describedby"?: string;
  }) => ReactNode;
}) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
        {required ? (
          <span aria-hidden="true" className="ml-0.5 text-danger">
            *
          </span>
        ) : null}
      </label>
      {children({
        id,
        ...(required ? { required } : {}),
        ...(error ? { "aria-invalid": true as const } : {}),
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
      })}
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-fg-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function OrderSummary({
  id,
  quoteLines,
  subtotal,
  fee,
  zoneChosen,
  total,
  pending,
  error,
  onRetry,
  framed = false,
}: {
  id: string;
  quoteLines:
    | {
        variantId: string;
        productName: string;
        variantName: string | null;
        quantity: number;
        lineTotal: number;
        image: Parameters<typeof ProductPhoto>[0]["image"] | null;
        issue: string | null;
      }[]
    | null;
  subtotal: number;
  fee: number | null;
  zoneChosen: boolean;
  total: number;
  pending: boolean;
  error: string | null;
  onRetry: () => void;
  framed?: boolean;
}) {
  return (
    <div className={cn("flex flex-col gap-5 px-6 pb-6", framed && "chamfer bg-surface-muted pt-6")}>
      <h2 id={id} className={cn("font-display text-lg font-semibold", !framed && "sr-only")}>
        Ma commande
      </h2>
      {error ? (
        <p role="alert" className="text-sm">
          {error}{" "}
          <button type="button" onClick={onRetry} className="min-h-11 font-semibold underline">
            Réessayer
          </button>
        </p>
      ) : null}
      {quoteLines === null ? (
        <div className="flex flex-col gap-3" aria-busy="true">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="checkout-lines">
          {quoteLines.map((line) => (
            <li
              key={line.variantId}
              className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] items-center gap-3"
            >
              <span className="chamfer-sm relative aspect-square overflow-hidden bg-white">
                {line.image ? (
                  <ProductPhoto image={line.image} sizes="56px" padding="p-1" />
                ) : (
                  <ProductImageFallback name={line.productName} />
                )}
                <span className="absolute top-0 right-0 grid size-5 place-items-center bg-interactive text-[11px] font-bold text-on-interactive">
                  {line.quantity}
                  <span className="sr-only"> exemplaire(s)</span>
                </span>
              </span>
              <span className="min-w-0 text-sm">
                <span className="line-clamp-2 font-medium">{line.productName}</span>
                {line.variantName ? (
                  <span className="block text-fg-muted">{line.variantName}</span>
                ) : null}
                {line.issue ? (
                  <span className="block font-medium text-danger">Plus disponible</span>
                ) : null}
              </span>
              <span className="tabular text-sm font-semibold">
                {formatXof(toXof(line.lineTotal))}
              </span>
            </li>
          ))}
        </ul>
      )}
      {/* Pas d'atténuation par opacité (contraste) : l'état « mise à jour » est annoncé. */}
      <p aria-live="polite" className="text-xs font-medium text-fg-muted empty:hidden">
        {pending && quoteLines !== null ? "Mise à jour des prix…" : ""}
      </p>
      <dl className="flex flex-col gap-2 border-t border-line pt-4 text-sm" aria-busy={pending}>
        <div className="flex justify-between gap-4">
          <dt className="text-fg-muted">Sous-total</dt>
          <dd className="tabular">{quoteLines === null ? "…" : formatXof(toXof(subtotal))}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-fg-muted">Livraison</dt>
          <dd className="tabular text-right" data-testid="checkout-fee">
            {!zoneChosen
              ? "Choisis ta zone"
              : fee === null
                ? "À confirmer"
                : fee === 0
                  ? "Offerte"
                  : formatXof(toXof(fee))}
          </dd>
        </div>
        <div className="flex justify-between gap-4 border-t border-line pt-3 text-base font-semibold">
          <dt>{fee === null ? "Total hors livraison" : "Total"}</dt>
          <dd className="tabular" data-testid="checkout-total">
            {quoteLines === null ? "…" : formatXof(toXof(total))}
          </dd>
        </div>
      </dl>
      <p className="text-xs leading-relaxed text-fg-muted">
        Prix et disponibilité vérifiés une dernière fois à la confirmation. Si un prix change, tu
        verras le nouveau total avant de confirmer.
      </p>
    </div>
  );
}
