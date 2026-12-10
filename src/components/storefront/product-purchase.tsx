"use client";

import { Check, Minus, Plus, Share2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { AvailabilityLabel, isPurchasable } from "@/components/commerce/availability";
import { FavoriteButton } from "@/components/commerce/favorite-button";
import { ProductImageFallback } from "@/components/commerce/product-image-fallback";
import { ProductPhoto } from "@/components/commerce/product-photo";
import { Button } from "@/components/ui/button";
import { addToCart, MAX_LINE_QUANTITY } from "@/features/cart/store";
import type { ProductDetail } from "@/features/catalog/types";
import { findVariant, isCombinationAvailable, optionAxes } from "@/features/catalog/variants";
import { formatXof } from "@/lib/commerce/money";
import { cn } from "@/lib/utils/cn";

type Props = { product: ProductDetail; initialSku?: string | undefined };

/**
 * Bloc d'achat de la fiche produit : galerie liée à la variante, options, quantité,
 * ajout au panier, achat immédiat (sans toucher au panier existant), favori, partage.
 * Le prix affiché est indicatif : il est relu en base à chaque étape de la commande.
 */
export function ProductPurchase({ product, initialSku }: Props) {
  const router = useRouter();
  const axes = useMemo(() => optionAxes(product.variants), [product.variants]);
  const initial =
    product.variants.find((v) => v.sku === initialSku) ??
    product.variants.find((v) => v.isDefault) ??
    product.variants[0];
  const [selection, setSelection] = useState<Record<string, string>>(() => ({
    ...(initial?.options ?? {}),
  }));
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState<string | null>(null);
  const [shareState, setShareState] = useState<"idle" | "copied" | "error">("idle");
  const statusId = useId();
  const addedTimer = useRef<number | undefined>(undefined);

  const variant = axes.length === 0 ? initial : findVariant(product.variants, selection);
  const purchasable = Boolean(variant && isPurchasable(variant.availability));

  const images = useMemo(() => {
    const own = variant ? product.images.filter((i) => i.variantId === variant.id) : [];
    const shared = product.images.filter((i) => i.variantId === null);
    const rest = product.images.filter((i) => i.variantId !== null && !own.includes(i));
    return [...own, ...shared, ...rest];
  }, [product.images, variant]);
  const [activeImage, setActiveImage] = useState(0);
  const shown = images[Math.min(activeImage, images.length - 1)];

  // L'URL reflète la variante choisie (lien partageable, retour arrière cohérent).
  useEffect(() => {
    if (!variant || product.variants.length < 2) return;
    const url = new URL(window.location.href);
    url.searchParams.set("variante", variant.sku);
    window.history.replaceState(window.history.state, "", url);
  }, [variant, product.variants.length]);

  useEffect(() => () => window.clearTimeout(addedTimer.current), []);

  const choose = (key: string, value: string) => {
    setSelection((current) => {
      const next = { ...current, [key]: value };
      // Combinaison inexistante : on garde la valeur choisie et on adopte la première
      // variante qui la contient (jamais de combinaison inventée).
      if (findVariant(product.variants, next)) return next;
      const fallback = product.variants.find((v) => v.options[key] === value);
      return fallback ? { ...fallback.options } : current;
    });
    setActiveImage(0);
  };

  const onAdd = () => {
    if (!variant || !purchasable) return;
    const total = addToCart(variant.id, quantity);
    setAdded(
      total > 0
        ? `Ajouté au panier (${total} au total pour cette variante).`
        : "Panier plein (50 lignes maximum).",
    );
    window.clearTimeout(addedTimer.current);
    addedTimer.current = window.setTimeout(() => setAdded(null), 6000);
  };

  const onBuyNow = () => {
    if (!variant || !purchasable) return;
    const params = new URLSearchParams({ direct: `${variant.id}:${quantity}` });
    router.push(`/commande?${params.toString()}`);
  };

  const onShare = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: product.name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setShareState("copied");
    } catch (error) {
      if ((error as Error).name !== "AbortError") setShareState("error");
    }
  };

  const price = variant?.price ?? product.priceMin;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-14">
      {/* Galerie */}
      <div className="flex flex-col gap-3 lg:sticky lg:top-[calc(var(--header-height)+1.5rem)] lg:self-start">
        <div className="chamfer chamfer-lg relative aspect-[4/5] overflow-hidden bg-surface-muted">
          {shown ? (
            <ProductPhoto
              key={shown.src}
              image={shown}
              alt={shown.alt}
              priority
              sizes="(min-width: 1024px) 50vw, 100vw"
            />
          ) : (
            <ProductImageFallback name={product.name} />
          )}
        </div>
        {images.length > 1 ? (
          <ul className="flex gap-2" aria-label="Photos du produit">
            {images.map((img, i) => (
              <li key={img.src}>
                <button
                  type="button"
                  onClick={() => setActiveImage(i)}
                  aria-current={img === shown ? "true" : undefined}
                  aria-label={`Photo ${i + 1} sur ${images.length}`}
                  className="block size-16 rounded-sm border border-line p-0.5 aria-[current=true]:border-fg sm:size-20"
                >
                  <span className="chamfer chamfer-sm block size-full overflow-hidden bg-surface-muted">
                    <ProductPhoto image={img} sizes="80px" padding="p-1" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {/* Achat */}
      <div className="flex flex-col gap-7">
        <div className="flex flex-col gap-3">
          {product.categoryName ? (
            <p className="text-xs font-semibold tracking-wide text-fg-subtle uppercase">
              {product.categoryName}
            </p>
          ) : null}
          <h1 className="font-display text-4xl font-medium break-words">{product.name}</h1>
          <p className="tabular text-2xl font-semibold" aria-live="polite">
            {formatXof(price)}
          </p>
          {variant ? (
            <AvailabilityLabel availability={variant.availability} className="text-sm" />
          ) : null}
        </div>

        {axes.map((axis) => (
          <fieldset key={axis.key} className="flex flex-col gap-3">
            <legend className="mb-3 text-sm">
              <span className="font-semibold">{axis.label}</span>
              {selection[axis.key] ? (
                <span className="text-fg-muted"> : {selection[axis.key]}</span>
              ) : null}
            </legend>
            <div className="flex flex-wrap gap-2">
              {axis.values.map((value) => {
                const checked = selection[axis.key] === value;
                const possible = isCombinationAvailable(
                  product.variants,
                  selection,
                  axis.key,
                  value,
                );
                return (
                  <label
                    key={value}
                    className={cn(
                      "relative inline-flex min-h-11 cursor-pointer items-center rounded-md border px-4 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
                      checked
                        ? "border-fg bg-interactive text-on-interactive"
                        : "border-line-strong hover:border-fg",
                      !possible && !checked && "border-dashed text-fg-muted",
                    )}
                  >
                    <input
                      type="radio"
                      name={axis.key}
                      value={value}
                      checked={checked}
                      onChange={() => choose(axis.key, value)}
                      className="sr-only"
                    />
                    {value}
                    {!possible && !checked ? (
                      <span className="sr-only"> (autre combinaison)</span>
                    ) : null}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}

        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <span id={`${statusId}-qty`} className="text-sm font-semibold">
              Quantité
            </span>
            <div
              role="group"
              aria-labelledby={`${statusId}-qty`}
              className="inline-flex h-11 items-center rounded-md border border-line-strong"
            >
              <button
                type="button"
                className="grid size-11 place-items-center disabled:text-fg-subtle"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={quantity <= 1}
                aria-label="Diminuer la quantité"
              >
                <Minus aria-hidden="true" className="size-4" />
              </button>
              <output className="tabular w-8 text-center text-sm font-semibold" aria-live="polite">
                {quantity}
              </output>
              <button
                type="button"
                className="grid size-11 place-items-center disabled:text-fg-subtle"
                onClick={() => setQuantity((q) => Math.min(MAX_LINE_QUANTITY, q + 1))}
                disabled={quantity >= MAX_LINE_QUANTITY}
                aria-label="Augmenter la quantité"
              >
                <Plus aria-hidden="true" className="size-4" />
              </button>
            </div>
          </div>

          {/* Actions : barre collante en bas d'écran sur mobile. */}
          <div className="pb-safe fixed inset-x-0 bottom-0 z-[calc(var(--z-sticky)+1)] grid grid-cols-2 gap-2 border-t border-line bg-background p-3 md:static md:z-auto md:border-0 md:bg-transparent md:p-0">
            <Button size="lg" onClick={onAdd} disabled={!purchasable} data-testid="add-to-cart">
              Ajouter au panier
            </Button>
            <Button size="lg" variant="secondary" onClick={onBuyNow} disabled={!purchasable}>
              Acheter maintenant
            </Button>
          </div>
          <p id={statusId} role="status" className="min-h-5 text-sm">
            {added ? (
              <span className="inline-flex items-center gap-2 text-success">
                <Check aria-hidden="true" className="size-4" />
                {added}{" "}
                <Link href="/panier" className="font-semibold text-fg underline underline-offset-4">
                  Voir le panier
                </Link>
              </span>
            ) : !purchasable && variant ? (
              <span className="text-fg-muted">Cette variante est en rupture (stock simulé).</span>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <FavoriteButton slug={product.slug} name={product.name} withLabel />
          <button
            type="button"
            onClick={onShare}
            className="inline-flex h-11 items-center gap-2 rounded-full border border-line-strong px-4 text-sm font-medium hover:border-fg"
          >
            <Share2 aria-hidden="true" className="size-4" />
            Partager
          </button>
          <span role="status" className="self-center text-xs text-fg-muted">
            {shareState === "copied"
              ? "Lien copié."
              : shareState === "error"
                ? "Copie impossible : utilise l'adresse de la page."
                : ""}
          </span>
        </div>
      </div>
    </div>
  );
}
