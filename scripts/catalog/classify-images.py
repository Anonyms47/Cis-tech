"""Classe les images du catalogue : « packshot » (fond blanc/clair uniforme) ou « scene ».

Mesure objective sur les bordures de l'image (aucune modification des fichiers) :
packshot si ≥ 92 % des pixels de bordure sont presque blancs (luminance ≥ 235).
Sortie : data/catalog/image-presentation.json (déterministe, trié).
Usage : .venv-brand/bin/python -I scripts/catalog/classify-images.py
"""
import json
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "public" / "images" / "catalog"
OUT = ROOT / "data" / "catalog" / "image-presentation.json"


def border_ratio(path: Path) -> float:
    im = Image.open(path).convert("L")
    im.thumbnail((200, 200))
    w, h = im.size
    px = im.load()
    band = max(2, min(w, h) // 25)
    total = light = 0
    for y in range(h):
        for x in range(w):
            if x < band or y < band or x >= w - band or y >= h - band:
                total += 1
                light += px[x, y] >= 235
    return light / total


result = {}
for f in sorted(SRC.iterdir()):
    if f.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
        continue
    ratio = border_ratio(f)
    result[f.name] = {"presentation": "packshot" if ratio >= 0.92 else "scene", "lightBorder": round(ratio, 3)}

OUT.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
counts = {k: sum(1 for v in result.values() if v["presentation"] == k) for k in ("packshot", "scene")}
print(f"{OUT.relative_to(ROOT)} : {counts}")
