#!/usr/bin/env python3
"""
CIS-TECH — Génération reproductible des déclinaisons techniques du logo.

Entrée  : brand-source/original-pack/ (originaux en lecture seule, vérifiés par SHA-256)
Sorties : public/brand/** et src/components/brand/brand-assets.generated.ts

Principes :
  * Aucune modification des originaux. Toute opération est non destructive.
  * Opérations autorisées : nettoyage du voile alpha (< 16 → 0), normalisation de la couleur
    d'encre, recadrage, extraction de composantes connexes, redimensionnement proportionnel,
    composition sur fond uni. AUCUN redessin ni déformation.
  * Les variantes rejetées (03 hexagone, 06 compact) ne sont jamais utilisées.

Dépendances : Python 3.11+, Pillow, NumPy.  Usage : pnpm brand:build
"""

from __future__ import annotations

import hashlib
import json
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "brand-source" / "original-pack"
OUT = ROOT / "public" / "brand"
TS_OUT = ROOT / "src" / "components" / "brand" / "brand-assets.generated.ts"

INK = (10, 10, 10)  # #0a0a0a mesuré sur la variante 01
PAPER = (255, 255, 255)
HAZE_THRESHOLD = 16  # alpha < 16 (≈ 6 %) = voile résiduel de détourage
OPAQUE_THRESHOLD = 245


# --------------------------------------------------------------------------- utilitaires
def verify_sources() -> None:
    for line in (SRC / "SHA256SUMS").read_text().splitlines():
        expected, name = line.split(maxsplit=1)
        actual = hashlib.sha256((SRC / name).read_bytes()).hexdigest()
        if actual != expected:
            raise SystemExit(f"Empreinte invalide pour {name} : original modifié ?")


def load_rgba(rel: str) -> np.ndarray:
    return np.array(Image.open(SRC / rel).convert("RGBA"))


def clean_alpha(arr: np.ndarray) -> np.ndarray:
    out = arr.copy()
    alpha = out[..., 3]
    alpha[alpha < HAZE_THRESHOLD] = 0
    alpha[alpha >= OPAQUE_THRESHOLD] = 255
    return out


def recolor(arr: np.ndarray, rgb: tuple[int, int, int]) -> np.ndarray:
    """Encre monochrome uniforme (élimine les franges de couleur des pixels semi-transparents)."""
    out = arr.copy()
    out[..., 0], out[..., 1], out[..., 2] = rgb
    out[out[..., 3] == 0, :3] = 0
    return out


def trim(arr: np.ndarray, pad: int = 2) -> np.ndarray:
    ys, xs = np.where(arr[..., 3] > 0)
    y0, y1 = max(ys.min() - pad, 0), min(ys.max() + pad + 1, arr.shape[0])
    x0, x1 = max(xs.min() - pad, 0), min(xs.max() + pad + 1, arr.shape[1])
    return arr[y0:y1, x0:x1]


def label_components(mask: np.ndarray) -> tuple[np.ndarray, int]:
    """Étiquetage 8-connexe (sans SciPy)."""
    labels = np.zeros(mask.shape, dtype=np.int32)
    h, w = mask.shape
    current = 0
    for sy, sx in zip(*np.where(mask)):
        if labels[sy, sx]:
            continue
        current += 1
        labels[sy, sx] = current
        queue = deque([(sy, sx)])
        while queue:
            y, x = queue.popleft()
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    ny, nx = y + dy, x + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not labels[ny, nx]:
                        labels[ny, nx] = current
                        queue.append((ny, nx))
    return labels, current


def dilate(mask: np.ndarray, radius: int) -> np.ndarray:
    out = mask.copy()
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            out |= np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
    return out


def extract_emblem(arr: np.ndarray) -> np.ndarray:
    """
    Isole l'emblème octogonal d'un logo complet : composante connexe contenant le sommet
    de l'emblème + toutes les composantes contenues dans sa boîte englobante. Les connecteurs
    et la ligne horizontale (composante couvrant toute la largeur) sont exclus.
    """
    mask = arr[..., 3] >= 128
    labels, _ = label_components(mask)
    ys, xs = np.where(mask)
    top = ys.min()
    top_xs = xs[ys == top]
    seed = labels[top, int(np.median(top_xs))]
    sy, sx = np.where(labels == seed)
    y0, y1, x0, x1 = sy.min(), sy.max(), sx.min(), sx.max()
    keep = np.zeros_like(mask)
    for lab in np.unique(labels[y0 : y1 + 1, x0 : x1 + 1]):
        if lab == 0:
            continue
        ly, lx = np.where(labels == lab)
        if ly.min() >= y0 - 1 and ly.max() <= y1 + 1 and lx.min() >= x0 - 1 and lx.max() <= x1 + 1:
            keep |= labels == lab
    soft = dilate(keep, 2)  # conserve l'anticrénelage des bords
    out = arr.copy()
    out[..., 3] = np.where(soft, out[..., 3], 0)
    return trim(out)


def fill_silhouette(arr: np.ndarray) -> np.ndarray:
    """Masque de la silhouette pleine (trous intérieurs remplis) — remplissage depuis le bord."""
    ink = arr[..., 3] >= 128
    h, w = ink.shape
    outside = np.zeros_like(ink)
    queue = deque()
    for y in range(h):
        for x in (0, w - 1):
            if not ink[y, x] and not outside[y, x]:
                outside[y, x] = True
                queue.append((y, x))
    for x in range(w):
        for y in (0, h - 1):
            if not ink[y, x] and not outside[y, x]:
                outside[y, x] = True
                queue.append((y, x))
    while queue:
        y, x = queue.popleft()
        for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
            if 0 <= ny < h and 0 <= nx < w and not ink[ny, nx] and not outside[ny, nx]:
                outside[ny, nx] = True
                queue.append((ny, nx))
    return ~outside


def solid_badge(emblem: np.ndarray) -> np.ndarray:
    """
    Emblème encre + réserves blanches opaques (C, anneau) : rendu identique à l'original
    (noir sur blanc) mais lisible sur n'importe quel fond (onglets sombres, icônes).
    """
    silhouette = fill_silhouette(emblem)
    base = Image.new("RGBA", (emblem.shape[1], emblem.shape[0]), (0, 0, 0, 0))
    white = np.zeros_like(emblem)
    white[..., :3] = 255
    white[..., 3] = np.where(dilate(silhouette, 0), 255, 0)
    # On rétrécit légèrement le fond blanc pour qu'il ne dépasse jamais du contour encre.
    eroded = ~dilate(~silhouette, 2)
    white[..., 3] = np.where(eroded, 255, 0)
    base.alpha_composite(Image.fromarray(white))
    base.alpha_composite(Image.fromarray(emblem))
    return np.array(base)


def luminance_key(rgb: np.ndarray, ink: tuple[int, int, int]) -> np.ndarray:
    """Détourage d'un logo noir sur fond blanc opaque : alpha dérivé de la luminance."""
    lum = rgb[..., :3].astype(float) @ np.array([0.2126, 0.7152, 0.0722])
    ink_l = float(np.dot(ink, [0.2126, 0.7152, 0.0722]))
    alpha = np.clip((255.0 - lum) / (255.0 - ink_l), 0, 1) * 255
    out = np.zeros((*rgb.shape[:2], 4), dtype=np.uint8)
    out[..., 3] = alpha.astype(np.uint8)
    return out


def fit_square(arr: np.ndarray, size: int, content_ratio: float, background) -> Image.Image:
    """Place `arr` centré dans un carré, proportions strictement conservées."""
    img = Image.fromarray(arr)
    target = round(size * content_ratio)
    scale = target / max(img.size)
    resized = img.resize(
        (max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.LANCZOS
    )
    canvas = Image.new("RGBA", (size, size), background)
    canvas.alpha_composite(resized, ((size - resized.width) // 2, (size - resized.height) // 2))
    return canvas


MANIFEST: list[dict] = []


def save(img: Image.Image | np.ndarray, rel: str, **meta) -> None:
    if isinstance(img, np.ndarray):
        img = Image.fromarray(img)
    path = OUT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True)
    MANIFEST.append(
        {
            "path": f"/brand/{rel}",
            "width": img.width,
            "height": img.height,
            "bytes": path.stat().st_size,
            **meta,
        }
    )


# --------------------------------------------------------------------------- pipeline
def main() -> None:
    verify_sources()

    v01 = clean_alpha(load_rgba("Variantes/01-logo-principal-noir.png"))
    v02 = clean_alpha(load_rgba("Variantes/02-logo-principal-blanc.png"))
    v05 = clean_alpha(load_rgba("Variantes/05-logo-marine-cyan.png"))

    # Logos complets
    primary_light = trim(recolor(v01, INK))
    primary_dark = trim(recolor(v02, PAPER))
    save(primary_light, "logos/logo-primary-on-light.png", id="logoPrimaryOnLight",
         source="01-logo-principal-noir.png", status="provisional")
    save(primary_dark, "logos/logo-primary-on-dark.png", id="logoPrimaryOnDark",
         source="02-logo-principal-blanc.png", status="provisional")
    save(trim(v05), "logos/logo-exploration-navy-cyan.png", id="logoExplorationNavyCyan",
         source="05-logo-marine-cyan.png", status="exploration")

    # Original détouré (référence, résolution limitée)
    original = np.array(Image.open(SRC / "Reference/logo-original-site.png").convert("RGB"))
    keyed = luminance_key(original[:560], INK)  # lockup principal uniquement (au-dessus de y=560)
    keyed = recolor(clean_alpha(keyed), INK)
    save(trim(keyed), "logos/logo-original-reference.png", id="logoOriginalReference",
         source="logo-original-site.png", status="reference")

    # Emblèmes
    symbol_light = recolor(extract_emblem(v01), INK)  # figure/fond fidèle à l'original
    # Dans 02, les connecteurs sont soudés à l'anneau : extraction impossible sans retouche.
    # On utilise l'emblème autonome 04 (même interprétation « au trait » que 02, à valider).
    v04 = clean_alpha(load_rgba("Variantes/04-embleme-blanc.png"))
    symbol_dark = trim(recolor(v04, PAPER))
    badge = solid_badge(symbol_light)
    save(symbol_light, "symbols/symbol-on-light.png", id="symbolOnLight",
         source="01-logo-principal-noir.png (emblème extrait)", status="provisional")
    save(symbol_dark, "symbols/symbol-on-dark.png", id="symbolOnDark",
         source="04-embleme-blanc.png", status="provisional")
    save(badge, "symbols/symbol-badge.png", id="symbolBadge",
         source="01-logo-principal-noir.png (emblème + réserves blanches)", status="provisional")

    # Favicons (badge : lisible sur onglets clairs ET sombres)
    favicon_frames = []
    for size in (16, 32, 48):
        frame = fit_square(badge, size, 1.0, (0, 0, 0, 0))
        favicon_frames.append(frame)
        if size in (16, 32):
            save(frame, f"favicons/favicon-{size}.png", id=f"favicon{size}",
                 source="symbol-badge", status="provisional")
    ico_path = OUT / "favicons" / "favicon.ico"
    favicon_frames[-1].save(ico_path, sizes=[(16, 16), (32, 32), (48, 48)],
                            append_images=favicon_frames[:-1])
    MANIFEST.append({"path": "/brand/favicons/favicon.ico", "width": 48, "height": 48,
                     "bytes": ico_path.stat().st_size, "id": "faviconIco",
                     "source": "symbol-badge", "status": "provisional"})

    # Icônes d'application (fond opaque blanc : iOS remplit la transparence en noir)
    save(fit_square(symbol_light, 180, 0.72, PAPER + (255,)), "app-icons/apple-touch-icon.png",
         id="appleTouchIcon", source="symbol-on-light", status="provisional")
    for size in (192, 512):
        save(fit_square(symbol_light, size, 0.72, PAPER + (255,)), f"app-icons/icon-{size}.png",
             id=f"pwaIcon{size}", source="symbol-on-light", status="provisional")
    # Maskable : zone de sécurité = cercle de 80 % ; l'emblème occupe 56 % du côté.
    save(fit_square(symbol_light, 512, 0.56, PAPER + (255,)), "app-icons/icon-maskable-512.png",
         id="pwaIconMaskable", source="symbol-on-light", status="provisional")

    write_typescript_manifest()
    (OUT / "manifest.json").write_text(json.dumps(MANIFEST, indent=2, ensure_ascii=False) + "\n")
    for item in MANIFEST:
        print(f"{item['path']:<48} {item['width']:>5}×{item['height']:<5} {item['bytes']:>8} o  {item['status']}")


def write_typescript_manifest() -> None:
    entries = [m for m in MANIFEST if m["path"].endswith(".png")]
    lines = [
        "// Fichier GÉNÉRÉ par scripts/brand/build_brand_assets.py — ne pas modifier à la main.",
        "// Statuts : provisional = exploitable, en attente de validation CIS-TECH ;",
        "//           exploration = piste non approuvée ; reference = original, résolution limitée.",
        "",
        "export const BRAND_ASSETS = {",
    ]
    for m in entries:
        lines.append(
            f'  {m["id"]}: {{ src: "{m["path"]}", width: {m["width"]}, height: {m["height"]}, '
            f'status: "{m["status"]}" }},'
        )
    lines += [
        "} as const;",
        "",
        "export type BrandAssetId = keyof typeof BRAND_ASSETS;",
        "",
    ]
    TS_OUT.parent.mkdir(parents=True, exist_ok=True)
    TS_OUT.write_text("\n".join(lines))


if __name__ == "__main__":
    main()
