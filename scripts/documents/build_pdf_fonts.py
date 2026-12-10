#!/usr/bin/env python3
"""Instances statiques des polices de marque pour les documents PDF (D-048).

Les polices web sont variables (woff2, Fontsource, SIL OFL 1.1) : le moteur PDF (pdfkit/fontkit)
ne sait pas sous-ensembler une police variable. Ce script fige les graisses utiles en TTF, à
partir des MÊMES fichiers que le site, sans autre modification (même dessin, même licence).

Usage (outil de développement, hors dépendances du projet) :
    python3 -m venv .venv-fonts && .venv-fonts/bin/pip install fonttools brotli
    .venv-fonts/bin/python scripts/documents/build_pdf_fonts.py
"""

from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parents[2]
SOURCES = ROOT / "node_modules" / "@fontsource-variable"
OUT = ROOT / "src" / "server" / "documents" / "fonts"

INSTANCES = [
    ("manrope/files/manrope-latin-wght-normal.woff2", 400, "manrope-400.ttf"),
    ("manrope/files/manrope-latin-wght-normal.woff2", 600, "manrope-600.ttf"),
    ("space-grotesk/files/space-grotesk-latin-wght-normal.woff2", 500, "space-grotesk-500.ttf"),
]


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for source, weight, name in INSTANCES:
        font = TTFont(SOURCES / source)
        static = instantiateVariableFont(font, {"wght": weight}, updateFontNames=False)
        static.flavor = None  # TTF brut : fontkit l'intègre sans décompression woff2
        static.save(OUT / name)
        print(f"{name}: {(OUT / name).stat().st_size} octets")


if __name__ == "__main__":
    main()
