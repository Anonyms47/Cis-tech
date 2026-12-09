#!/usr/bin/env python3
"""
CIS-TECH — Système de marques vectorielles (Phase 0.1, décisions D-001, D-002, D-004).

Une SEULE géométrie de référence produit toutes les déclinaisons :
  Full Signature · Horizontal Lockup · Compact Signature · Brand Symbol · Micro Mark · Motion Mark

Emblème : RECONSTRUCTION GÉOMÉTRIQUE de l'emblème octogonal original
(brand-source/original-pack/Reference/logo-original-site.png). Les proportions ont été
ajustées sur la référence par optimisation du recouvrement (IoU), puis arrondies sur une
grille de construction (rayon R = 100). Ce n'est PAS un fichier officiel de CIS-TECH.

Wordmark « CIS-TECH » : glyphes Montserrat SemiBold (SIL OFL 1.1, police la plus proche
des lettres de l'original parmi les candidates testées), vectorisés et placés aux positions
mesurées sur la variante 01. Slogan (nouvelles compositions) : Manrope Medium, texte
« La Technologie à portée de main » (D-002). Les polices ne sont pas distribuées : seuls
les contours des lettres utilisées sont intégrés aux SVG (usage permis par l'OFL).

Sorties :
  public/brand/marks/*.svg, public/brand/marks/manifest.json
  public/brand/favicons/{favicon.svg, favicon-16.png, favicon-32.png, favicon.ico}
  public/brand/app-icons/{apple-touch-icon.png, icon-192.png, icon-512.png, icon-maskable-512.png}
  src/components/brand/brand-marks.generated.ts

Dépendances (versions figées) : scripts/brand/requirements.txt
Usage : pnpm brand:marks   (puis pnpm brand:verify pour la comparaison à la référence)
"""

from __future__ import annotations

import io
import json
import math
from dataclasses import dataclass, field
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "brand"
TS_OUT = ROOT / "src" / "components" / "brand" / "brand-marks.generated.ts"
MONTSERRAT = ROOT / "brand-source" / "fonts" / "montserrat-latin-600-normal.woff"
MANROPE = ROOT / "node_modules" / "@fontsource-variable" / "manrope" / "files" / "manrope-latin-wght-normal.woff2"

OBSIDIAN = "#08090B"
WHITE = "#FFFFFF"
SLOGAN = "La Technologie à portée de main"
WORDMARK = "CIS-TECH"

# --------------------------------------------------------------------------- géométrie
# Grille de construction de l'emblème (unités ; R = rayon circonscrit de l'octogone).
# Valeurs ajustées (IoU) sur l'original puis arrondies — voir docs/BRAND_ASSETS.md.
R = 100.0
EMBLEM = {
    "ring": 14.0,  # épaisseur de l'anneau noir extérieur (= épaisseur du « C »)
    "band": 10.0,  # bande blanche octogonale
    "gap": 13.0,  # demi-hauteur de la coupure horizontale de la bande
    "link_half": 6.5,  # demi-hauteur des connecteurs
    "link_inner": 44.0,  # extrémité intérieure des connecteurs (côté « C »)
    "link_outer": 64.0,  # base de la pointe extérieure des connecteurs
    "c_outer": 38.0,  # rayon extérieur du « C »
    "c_inner": 24.0,  # rayon intérieur du « C »
    "c_open": 33.0,  # demi-angle d'ouverture du « C » (degrés)
}
# Micro Mark : même octogone et même centre, détails supprimés, « C » renforcé (≤ 32 px).
MICRO = {"c_outer": 50.0, "c_inner": 26.0, "c_open": 36.0}

COS22 = math.cos(math.radians(22.5))


def fmt(v: float) -> str:
    s = f"{v:.2f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def octagon(cx: float, cy: float, r: float) -> list[tuple[float, float]]:
    """Octagone régulier, sommet en haut (géométrie de l'original)."""
    return [
        (cx + r * math.cos(math.radians(-90 + 45 * k)), cy + r * math.sin(math.radians(-90 + 45 * k)))
        for k in range(8)
    ]


def inset_radius(r: float, d: float) -> float:
    """Rayon circonscrit de l'octogone décalé vers l'intérieur de d (côtés parallèles)."""
    return (r * COS22 - d) / COS22


@dataclass
class Shape:
    """Sous-chemin fermé : `d` SVG exact + polygone aplati pour le rendu raster."""

    d: str
    poly: list[tuple[float, float]]


def poly_shape(points: list[tuple[float, float]], reverse: bool = False) -> Shape:
    pts = list(reversed(points)) if reverse else points
    d = "M" + " L".join(f"{fmt(x)} {fmt(y)}" for x, y in pts) + " Z"
    return Shape(d, pts)


def band_piece(cx: float, cy: float, r_out: float, r_in: float, gap: float, top: bool) -> Shape:
    """Moitié de la bande octogonale au-dessus (ou au-dessous) de la coupure horizontale."""
    sign = -1 if top else 1

    def side(r: float) -> list[tuple[float, float]]:
        # Sommets strictement au-delà de la coupure + intersections avec y = cy ± gap.
        v = octagon(cx, cy, r)
        left, right = v[6], v[2]  # sommets gauche (180°) et droit (0°)
        corner_l, corner_r = (v[7], v[1]) if top else (v[5], v[3])
        t = gap / (r * math.sin(math.radians(45)))
        il = (left[0] + t * (corner_l[0] - left[0]), cy + sign * gap)
        ir = (right[0] + t * (corner_r[0] - right[0]), cy + sign * gap)
        mid = [v[7], v[0], v[1]] if top else [v[5], v[4], v[3]]
        return [il, *mid, ir]

    outer = side(r_out)
    inner = side(r_in)
    return poly_shape(outer + list(reversed(inner)), reverse=True)


def link(cx: float, cy: float, sign: int, half: float, inner: float, outer: float) -> Shape:
    """Connecteur horizontal : extrémité intérieure droite, pointe extérieure à 45°."""
    a, b, tip = cx + sign * inner, cx + sign * outer, cx + sign * (outer + half)
    pts = [(a, cy - half), (b, cy - half), (tip, cy), (b, cy + half), (a, cy + half)]
    return poly_shape(pts if sign > 0 else list(reversed(pts)), reverse=True)


def letter_c(cx: float, cy: float, ro: float, ri: float, open_deg: float) -> Shape:
    """« C » géométrique : secteur d'anneau ouvert à droite, coupes radiales."""
    a = math.radians(open_deg)
    p1 = (cx + ro * math.cos(a), cy - ro * math.sin(a))
    p2 = (cx + ro * math.cos(a), cy + ro * math.sin(a))
    p3 = (cx + ri * math.cos(a), cy + ri * math.sin(a))
    p4 = (cx + ri * math.cos(a), cy - ri * math.sin(a))
    d = (
        f"M{fmt(p1[0])} {fmt(p1[1])} A{fmt(ro)} {fmt(ro)} 0 1 0 {fmt(p2[0])} {fmt(p2[1])} "
        f"L{fmt(p3[0])} {fmt(p3[1])} A{fmt(ri)} {fmt(ri)} 0 1 1 {fmt(p4[0])} {fmt(p4[1])} Z"
    )
    n = 96
    span = 2 * math.pi - 2 * a
    outer = [(cx + ro * math.cos(a + span * i / n), cy - ro * math.sin(a + span * i / n)) for i in range(n + 1)]
    inner = [(cx + ri * math.cos(a + span * i / n), cy - ri * math.sin(a + span * i / n)) for i in range(n + 1)]
    return Shape(d, outer + list(reversed(inner)))


@dataclass
class Emblem:
    outline: Shape
    holes: dict[str, Shape]

    def path(self) -> str:
        return " ".join([self.outline.d, *(h.d for h in self.holes.values())])


def brand_symbol(cx: float, cy: float, scale: float = 1.0) -> Emblem:
    e = {k: v * scale for k, v in EMBLEM.items() if k != "c_open"}
    r = R * scale
    r_out = inset_radius(r, e["ring"])
    r_in = inset_radius(r, e["ring"] + e["band"])
    return Emblem(
        poly_shape(octagon(cx, cy, r)),
        {
            "bandTop": band_piece(cx, cy, r_out, r_in, e["gap"], top=True),
            "bandBottom": band_piece(cx, cy, r_out, r_in, e["gap"], top=False),
            "linkLeft": link(cx, cy, -1, e["link_half"], e["link_inner"], e["link_outer"]),
            "linkRight": link(cx, cy, 1, e["link_half"], e["link_inner"], e["link_outer"]),
            "letter": letter_c(cx, cy, e["c_outer"], e["c_inner"], EMBLEM["c_open"]),
        },
    )


def micro_mark(cx: float, cy: float) -> Emblem:
    return Emblem(
        poly_shape(octagon(cx, cy, R)),
        {"letter": letter_c(cx, cy, MICRO["c_outer"], MICRO["c_inner"], MICRO["c_open"])},
    )


# --------------------------------------------------------------------------- typographie
class Font:
    def __init__(self, path: Path, wght: int | None = None) -> None:
        self.tt = TTFont(path)
        if wght is not None and "fvar" in self.tt:
            self.tt = instantiateVariableFont(self.tt, {"wght": wght})
        self.glyphs = self.tt.getGlyphSet()
        self.cmap = self.tt.getBestCmap()
        self.cap = self.tt["OS/2"].sCapHeight
        self.upem = self.tt["head"].unitsPerEm
        # Données TrueType (instance statique) pour HarfBuzz, qui ne lit pas le WOFF2.
        buffer = io.BytesIO()
        self.tt.flavor = None
        self.tt.save(buffer)
        self.data = buffer.getvalue()

    def name(self, ch: str) -> str:
        return self.cmap[ord(ch)]

    def bounds(self, glyph: str, scale: float) -> tuple[float, float, float, float]:
        pen = BoundsPen(self.glyphs)
        self.glyphs[glyph].draw(TransformPen(pen, (scale, 0, 0, -scale, 0, 0)))
        return pen.bounds  # type: ignore[return-value]

    def path_d(self, glyph: str, scale: float, x: float, y: float) -> str:
        pen = SVGPathPen(self.glyphs, ntos=fmt)
        self.glyphs[glyph].draw(TransformPen(pen, (scale, 0, 0, -scale, x, y)))
        return pen.getCommands()


@dataclass
class Glyph:
    name: str
    x: float  # origine du glyphe (espace « wordmark » : ligne de base y = 0)


@dataclass
class Wordmark:
    """Wordmark dans son propre espace : ligne de base y = 0, encre à partir de x = 0."""

    font: Font
    scale: float
    glyphs: list[Glyph]
    width: float
    cap: float

    def paths(self, k: float, x0: float, baseline: float) -> list[str]:
        return [self.font.path_d(g.name, self.scale * k, x0 + g.x * k, baseline) for g in self.glyphs]


# Centres des lettres mesurés sur la variante 01 (unités de la grille, emblème centré en x = 0).
# « -T » forme un seul bloc mesuré (trait d'union accolé au T). Hauteur de capitale : 76,83.
MEASURED_CENTERS = [("C", -212.20), ("I", -158.33), ("S", -110.57), ("-T", -27.64),
                    ("E", 56.50), ("C", 128.05), ("H", 209.55)]
MEASURED_CAP = 76.83
# Le bloc mesuré est décalé de 3,05 unités vers la gauche par rapport à l'emblème :
# imprécision de la variante générée, corrigée pour centrer le wordmark.
CENTER_CORRECTION = 3.05


def build_wordmark(font: Font) -> Wordmark:
    scale = MEASURED_CAP / font.cap
    placed: list[Glyph] = []
    for chars, cx in MEASURED_CENTERS:
        names = [font.name(c) for c in chars]
        offsets, x = [], 0.0
        for n in names:
            offsets.append(x)
            x += font.glyphs[n].width * scale
        xmin = min(font.bounds(n, scale)[0] + o for n, o in zip(names, offsets))
        xmax = max(font.bounds(n, scale)[2] + o for n, o in zip(names, offsets))
        shift = cx + CENTER_CORRECTION - (xmin + xmax) / 2
        placed += [Glyph(n, o + shift) for n, o in zip(names, offsets)]
    left = min(font.bounds(g.name, scale)[0] + g.x for g in placed)
    right = max(font.bounds(g.name, scale)[2] + g.x for g in placed)
    glyphs = [Glyph(g.name, g.x - left) for g in placed]
    return Wordmark(font, scale, glyphs, right - left, MEASURED_CAP)


def shape_text(font: Font, text: str, size: float) -> tuple[list[Glyph], float]:
    """Mise en forme HarfBuzz (crénage GPOS), ligne de base y = 0."""
    hbfont = hb.Font(hb.Face(hb.Blob(font.data)))
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(hbfont, buf, {"kern": True, "liga": False})
    scale = size / font.upem
    order = font.tt.getGlyphOrder()
    x, glyphs = 0.0, []
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        glyphs.append(Glyph(order[info.codepoint], x + pos.x_offset * scale))
        x += pos.x_advance * scale
    return glyphs, scale


# --------------------------------------------------------------------------- compositions
@dataclass
class Element:
    d: str
    kind: str = "fill"  # fill | stroke
    width: float = 0.0
    part: str | None = None
    role: str = "emblem"  # emblem | rule | wordmark | slogan


@dataclass
class Mark:
    id: str
    label: str
    title: str
    box: tuple[float, float, float, float]  # minx, miny, w, h
    elements: list[Element] = field(default_factory=list)
    emblem: Emblem | None = None

    @property
    def view_box(self) -> str:
        return " ".join(fmt(v) for v in self.box)


RULE = 2.5


def full_signature(wm: Wordmark, manrope: Font) -> Mark:
    emblem = brand_symbol(0, 100)
    els = [Element(emblem.path())]
    # Filets supérieurs + connecteurs vers l'emblème (écart de 6 unités avec l'octogone).
    edge = octagon(0, 100, R)
    ll, bottom = edge[5], edge[4]
    nx, ny = -math.sin(math.radians(22.5)), math.cos(math.radians(22.5))
    ex, ey = ll[0] + 0.2 * (bottom[0] - ll[0]) + 6 * nx, ll[1] + 0.2 * (bottom[1] - ll[1]) + 6 * ny
    y_top = 194.7
    for s in (-1, 1):
        els.append(Element(f"M{fmt(s * 259)} {fmt(y_top)} H{fmt(s * 81)} L{fmt(s * -ex)} {fmt(ey)}",
                           "stroke", RULE, role="rule"))
    # Wordmark (capitale 76,83, ligne de base 291,87 comme sur l'original).
    baseline = 291.87
    els += [Element(d, role="wordmark") for d in wm.paths(1.0, -wm.width / 2, baseline)]
    # Filet inférieur : coupe centrale, cuvette et point (motif « connecté »).
    y_bot, cup, dot = 309.3, 13.8, 5.9
    els.append(Element(f"M-259 {fmt(y_bot)} H{fmt(-cup)} A{fmt(cup)} {fmt(cup)} 0 0 0 {fmt(cup)} {fmt(y_bot)} H259",
                       "stroke", RULE, role="rule"))
    els.append(Element(f"M{fmt(-dot)} {fmt(y_bot)} A{fmt(dot)} {fmt(dot)} 0 1 0 {fmt(dot)} {fmt(y_bot)} "
                       f"A{fmt(dot)} {fmt(dot)} 0 1 0 {fmt(-dot)} {fmt(y_bot)} Z", role="rule"))
    # Slogan Manrope Medium, justifié sur 488 unités, capitale à 7 unités sous la cuvette.
    glyphs, _ = shape_text(manrope, SLOGAN, 100)
    raw_w = glyphs[-1].x + manrope.glyphs[glyphs[-1].name].width * (100 / manrope.upem)
    size = 100 * 488 / raw_w
    glyphs, scale = shape_text(manrope, SLOGAN, size)
    cap_h = manrope.cap * scale
    top = y_bot + cup + RULE / 2 + 7
    base = top + cap_h
    x0 = -488 / 2
    lowest = 0.0
    for g in glyphs:
        d = manrope.path_d(g.name, scale, x0 + g.x, base)
        if d:  # les espaces n'ont pas de contour
            els.append(Element(d, role="slogan"))
            lowest = max(lowest, manrope.bounds(g.name, scale)[3])
    height = base + lowest + 0.5
    return Mark("fullSignature", "Full Signature", f"CIS-TECH — {SLOGAN}",
                (-260.25, 0, 520.5, round(height, 2)), els, emblem)


def horizontal_lockup(wm: Wordmark) -> Mark:
    emblem = brand_symbol(100, 100)
    k = 96 / wm.cap  # capitale = 48 % de la hauteur de l'emblème
    gap = 44
    x0 = 200 + gap
    baseline = 100 + 96 / 2
    els = [Element(emblem.path()), *(Element(d, role="wordmark") for d in wm.paths(k, x0, baseline))]
    return Mark("horizontalLockup", "Horizontal Lockup", "CIS-TECH",
                (0, 0, round(x0 + wm.width * k, 2), 200), els, emblem)


def compact_signature(wm: Wordmark) -> Mark:
    width = 340
    k = width / wm.width
    emblem = brand_symbol(width / 2, 100)
    gap = 26
    baseline = 200 + gap + wm.cap * k
    els = [Element(emblem.path()), *(Element(d, role="wordmark") for d in wm.paths(k, 0, baseline))]
    return Mark("compactSignature", "Compact Signature", "CIS-TECH",
                (0, 0, width, round(baseline + 2, 2)), els, emblem)


def symbol_mark() -> Mark:
    emblem = brand_symbol(100, 100)
    return Mark("brandSymbol", "Brand Symbol", "CIS-TECH", (0, 0, 200, 200), [Element(emblem.path())], emblem)


def micro() -> Mark:
    emblem = micro_mark(100, 100)
    return Mark("microMark", "Micro Mark", "CIS-TECH", (0, 0, 200, 200), [Element(emblem.path())], emblem)


def motion_mark() -> Mark:
    emblem = brand_symbol(100, 100)
    els = [Element(emblem.outline.d, part="octagon")]
    els += [Element(shape.d, part=name) for name, shape in emblem.holes.items()]
    return Mark("motionMark", "Motion Mark", "CIS-TECH", (0, 0, 200, 200), els, emblem)


# --------------------------------------------------------------------------- sorties SVG
def svg_static(mark: Mark, color: str) -> str:
    w, h = mark.box[2], mark.box[3]
    body = []
    for el in mark.elements:
        if el.kind == "stroke":
            body.append(f'<path data-role="{el.role}" fill="none" stroke="{color}" '
                        f'stroke-width="{fmt(el.width)}" d="{el.d}"/>')
        else:
            # evenodd pour l'emblème (réserves) ; nonzero pour les glyphes, dont les contours
            # peuvent se chevaucher (police variable instanciée).
            rule = "evenodd" if el.role == "emblem" else "nonzero"
            body.append(f'<path data-role="{el.role}" fill="{color}" fill-rule="{rule}" d="{el.d}"/>')
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{mark.view_box}" width="{fmt(w)}" '
        f'height="{fmt(h)}" role="img"><title>{mark.title}</title>{"".join(body)}</svg>\n'
    )


def svg_motion(mark: Mark) -> str:
    """Parties nommées (data-part) dans un masque : animables sans perdre la transparence."""
    holes = "".join(f'<path data-part="{el.part}" d="{el.d}"/>' for el in mark.elements[1:])
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{mark.view_box}" width="200" height="200" '
        f'role="img"><title>{mark.title}</title><defs><mask id="cis-motion-knockout" '
        f'maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200">'
        f'<rect width="200" height="200" fill="#fff"/><g fill="#000">{holes}</g></mask></defs>'
        f'<path data-part="octagon" fill="currentColor" mask="url(#cis-motion-knockout)" '
        f'd="{mark.elements[0].d}"/></svg>\n'
    )


def svg_favicon(mark: Mark) -> str:
    """Favicon SVG : s'adapte au thème du navigateur (onglets clairs / sombres)."""
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">'
        f"<style>path{{fill:{OBSIDIAN}}}@media (prefers-color-scheme:dark){{path{{fill:{WHITE}}}}}</style>"
        f'<path fill-rule="evenodd" d="{mark.elements[0].d}"/></svg>\n'
    )


# --------------------------------------------------------------------------- raster
SUPERSAMPLE = 8


def raster(emblem: Emblem, size: int, ratio: float, ink: str, paper: str | None, background: str | None) -> Image.Image:
    """Rendu de l'emblème. paper = couleur des réserves (None = transparentes)."""
    big = size * SUPERSAMPLE
    content = big * ratio
    k = content / (2 * R)
    off = (big - content) / 2

    def tr(pts: list[tuple[float, float]]) -> list[tuple[float, float]]:
        xs = [p[0] for p in emblem.outline.poly]
        ys = [p[1] for p in emblem.outline.poly]
        cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
        return [((x - cx + R) * k + off, (y - cy + R) * k + off) for x, y in pts]

    color = Image.new("RGBA", (big, big), background or (0, 0, 0, 0))
    layer = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    draw.polygon(tr(emblem.outline.poly), fill=ink)
    for hole in emblem.holes.values():
        draw.polygon(tr(hole.poly), fill=paper if paper else (0, 0, 0, 0))
    color.alpha_composite(layer)
    return color.resize((size, size), Image.LANCZOS)


MANIFEST: list[dict] = []


def record(rel: str, width: float, height: float, **meta) -> None:
    path = OUT / rel
    MANIFEST.append({"path": f"/brand/{rel}", "width": width, "height": height,
                     "bytes": path.stat().st_size, "status": "provisional", **meta})


def write(rel: str, text: str) -> Path:
    path = OUT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def save_png(img: Image.Image, rel: str, **meta) -> None:
    path = OUT / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path, optimize=True)
    record(rel, img.width, img.height, **meta)


# --------------------------------------------------------------------------- TypeScript
def write_typescript(marks: list[Mark]) -> None:
    lines = [
        "// Fichier GÉNÉRÉ par scripts/brand/build_brand_marks.py — ne pas modifier à la main.",
        "// Reconstruction vectorielle PROVISOIRE de la marque CIS-TECH (non approuvée par CIS-TECH).",
        "",
        "export type BrandMarkElement =",
        "  | {",
        '      readonly kind: "fill";',
        "      readonly d: string;",
        '      readonly fillRule: "evenodd" | "nonzero";',
        "      readonly part?: string;",
        "    }",
        '  | { readonly kind: "stroke"; readonly d: string; readonly width: number };',
        "",
        "export const BRAND_MARKS = {",
    ]
    for m in marks:
        lines.append(f"  {m.id}: {{")
        lines.append(f'    label: "{m.label}",')
        lines.append(f'    title: "{m.title}",')
        lines.append(f'    viewBox: "{m.view_box}",')
        lines.append(f"    width: {fmt(m.box[2])},")
        lines.append(f"    height: {fmt(m.box[3])},")
        lines.append('    status: "provisional",')
        lines.append("    elements: [")
        for el in m.elements:
            if el.kind == "stroke":
                lines.append(f'      {{ kind: "stroke", width: {fmt(el.width)}, d: "{el.d}" }},')
            else:
                rule = "evenodd" if el.role == "emblem" else "nonzero"
                part = f'part: "{el.part}", ' if el.part else ""
                lines.append(f'      {{ kind: "fill", fillRule: "{rule}", {part}d: "{el.d}" }},')
        lines.append("    ],")
        lines.append("  },")
    lines += [
        "} as const satisfies Record<",
        "  string,",
        "  {",
        "    label: string;",
        "    title: string;",
        "    viewBox: string;",
        "    width: number;",
        "    height: number;",
        '    status: "provisional";',
        "    elements: readonly BrandMarkElement[];",
        "  }",
        ">;",
        "",
        "export type BrandMarkId = keyof typeof BRAND_MARKS;",
        "",
    ]
    TS_OUT.write_text("\n".join(lines), encoding="utf-8")


# --------------------------------------------------------------------------- pipeline
SLUGS = {
    "fullSignature": "full-signature",
    "horizontalLockup": "horizontal-lockup",
    "compactSignature": "compact-signature",
    "brandSymbol": "brand-symbol",
    "microMark": "micro-mark",
}


def main() -> None:
    montserrat = Font(MONTSERRAT)
    manrope = Font(MANROPE, wght=500)
    wm = build_wordmark(montserrat)

    statics = [full_signature(wm, manrope), horizontal_lockup(wm), compact_signature(wm), symbol_mark(), micro()]
    motion = motion_mark()

    for mark in statics:
        for tone, color in (("obsidian", OBSIDIAN), ("white", WHITE)):
            rel = f"marks/{SLUGS[mark.id]}-{tone}.svg"
            write(rel, svg_static(mark, color))
            record(rel, mark.box[2], mark.box[3], id=f"{mark.id}:{tone}", mark=mark.label)
    write("marks/motion-mark.svg", svg_motion(motion))
    record("marks/motion-mark.svg", 200, 200, id="motionMark", mark=motion.label)

    micro_mark_ = statics[4]
    symbol = statics[3]
    write("favicons/favicon.svg", svg_favicon(micro_mark_))
    record("favicons/favicon.svg", 200, 200, id="faviconSvg", mark="Micro Mark")

    # Favicons raster : Micro Mark, réserves blanches opaques (lisible sur onglets sombres).
    assert micro_mark_.emblem and symbol.emblem
    frames = {s: raster(micro_mark_.emblem, s, 1.0, OBSIDIAN, WHITE, None) for s in (16, 32, 48)}
    for s in (16, 32):
        save_png(frames[s], f"favicons/favicon-{s}.png", id=f"favicon{s}", mark="Micro Mark")
    ico = OUT / "favicons" / "favicon.ico"
    frames[48].save(ico, sizes=[(16, 16), (32, 32), (48, 48)], append_images=[frames[16], frames[32]])
    record("favicons/favicon.ico", 48, 48, id="faviconIco", mark="Micro Mark")

    # Icônes d'application : Brand Symbol Obsidian sur fond blanc opaque (fidèle à l'original).
    save_png(raster(symbol.emblem, 180, 0.72, OBSIDIAN, None, WHITE), "app-icons/apple-touch-icon.png",
             id="appleTouchIcon", mark="Brand Symbol")
    for s in (192, 512):
        save_png(raster(symbol.emblem, s, 0.72, OBSIDIAN, None, WHITE), f"app-icons/icon-{s}.png",
                 id=f"pwaIcon{s}", mark="Brand Symbol")
    # Maskable : l'emblème tient dans le cercle de sécurité (80 %) ; il occupe 56 % du côté.
    save_png(raster(symbol.emblem, 512, 0.56, OBSIDIAN, None, WHITE), "app-icons/icon-maskable-512.png",
             id="pwaIconMaskable", mark="Brand Symbol")

    write_typescript([*statics, motion])
    write("marks/manifest.json", json.dumps(MANIFEST, indent=2, ensure_ascii=False) + "\n")
    for item in MANIFEST:
        print(f"{item['path']:<46} {fmt(item['width']):>7}×{fmt(item['height']):<7} {item['bytes']:>7} o")


if __name__ == "__main__":
    main()
