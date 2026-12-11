import "server-only";

import { createHash } from "node:crypto";

import sharp from "sharp";

/**
 * Traitement d'une photo envoyée par l'équipe (D-055). Le fichier n'est jamais conservé tel
 * quel : signature vérifiée (JPEG, PNG ou WebP seulement — ni SVG, ni GIF, ni HEIC), décodage
 * borné en pixels, orientation appliquée puis réencodage WebP SANS métadonnées (EXIF, GPS,
 * profil retirés), 1600 px au plus, et miniature 400 px. Le nom du fichier reçu n'est pas
 * utilisé : les chemins sont tirés par la base.
 */

export const PHOTO_MAX_BYTES = 8 * 1024 * 1024;
const MAX_INPUT_PIXELS = 40_000_000;
const MAIN_MAX = 1600;
const THUMB_MAX = 400;

export class PhotoError extends Error {}

export interface ProcessedImage {
  bytes: Buffer;
  width: number;
  height: number;
  sha256: string;
}

type Kind = "jpeg" | "png" | "webp";

/** Signature réelle du fichier (l'extension et le type annoncé ne comptent pas). */
export function sniffImageKind(bytes: Uint8Array): Kind | null {
  const at = (i: number) => bytes[i] ?? -1;
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "jpeg";
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => at(index) === value))
    return "png";
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

async function encode(input: Buffer, max: number, quality: number): Promise<ProcessedImage> {
  // `rotate()` applique l'orientation EXIF ; sans `withMetadata()`, aucune métadonnée n'est
  // recopiée dans le WebP produit.
  const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" })
    .rotate()
    .resize({ width: max, height: max, fit: "inside", withoutEnlargement: true })
    .webp({ quality, effort: 4 })
    .toBuffer({ resolveWithObject: true });
  return {
    bytes: data,
    width: info.width,
    height: info.height,
    sha256: createHash("sha256").update(data).digest("hex"),
  };
}

export async function processProductPhoto(
  input: Buffer,
): Promise<{ main: ProcessedImage; thumb: ProcessedImage }> {
  if (input.length === 0) throw new PhotoError("Fichier vide.");
  if (input.length > PHOTO_MAX_BYTES) throw new PhotoError("Photo trop lourde (8 Mo au plus).");
  const kind = sniffImageKind(input);
  if (!kind) throw new PhotoError("Format refusé : JPEG, PNG ou WebP uniquement.");

  const metadata = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" })
    .metadata()
    .catch(() => {
      throw new PhotoError("Image illisible ou trop grande (40 mégapixels au plus).");
    });
  // Le décodeur doit confirmer la signature (pas de fichier déguisé).
  if (metadata.format !== kind)
    throw new PhotoError("Format refusé : JPEG, PNG ou WebP uniquement.");
  if ((metadata.pages ?? 1) > 1) throw new PhotoError("Les images animées sont refusées.");
  if (!metadata.width || !metadata.height || Math.min(metadata.width, metadata.height) < 200) {
    throw new PhotoError("Photo trop petite (200 px au moins de côté).");
  }

  try {
    const [main, thumb] = await Promise.all([
      encode(input, MAIN_MAX, 82),
      encode(input, THUMB_MAX, 75),
    ]);
    return { main, thumb };
  } catch {
    throw new PhotoError("Image illisible ou trop grande (40 mégapixels au plus).");
  }
}
