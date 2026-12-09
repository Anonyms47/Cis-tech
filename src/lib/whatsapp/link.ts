/** Construit un lien « click to chat » WhatsApp à partir d'un numéro E.164. */
export function buildWhatsAppLink(e164: string, message: string): string {
  const digits = e164.replace(/^\+/, "");
  if (!/^\d{8,15}$/.test(digits)) throw new Error("Numéro WhatsApp invalide (E.164 attendu).");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
