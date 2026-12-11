/**
 * Supabase Auth renvoie le QR code TOTP sous forme `data:image/svg+xml;utf-8,<svg…>` (SVG brut,
 * non encodé). `next/image` refuse cette forme : on la ré-encode en base64. Toute autre forme
 * est refusée (null) plutôt que de transmettre un contenu inattendu au navigateur.
 */
const RAW_PREFIX = /^data:image\/svg\+xml;(?:utf-?8|charset=utf-?8),/i;
const BASE64_PREFIX = "data:image/svg+xml;base64,";

export function toSvgDataUri(qrCode: string): string | null {
  if (qrCode.startsWith(BASE64_PREFIX)) return qrCode;
  const match = RAW_PREFIX.exec(qrCode);
  if (!match) return null;
  const raw = qrCode.slice(match[0].length);
  const svg = raw.includes("%3C") || raw.includes("%3c") ? decodeURIComponent(raw) : raw;
  if (!/<svg[\s>]/i.test(svg)) return null;
  return BASE64_PREFIX + Buffer.from(svg, "utf8").toString("base64");
}
