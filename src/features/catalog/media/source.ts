/**
 * Photos envoyées par l'équipe (`/media/…`, D-055) : déjà réencodées en WebP à l'envoi
 * (1600 px et miniature 400 px). Elles sont servies telles quelles (`unoptimized`) : l'optimiseur
 * de Next relirait `/media` par une requête interne sans les identifiants de préproduction
 * (refusée en 401) et n'apporterait rien de plus. Les photos relevées restent optimisées.
 */
const MEDIA = /^\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;
const THUMB_MAX_PX = 200;

/** Source à donner à `next/image` et s'il faut contourner l'optimiseur. */
export function photoSource(src: string, sizes: string): { src: string; unoptimized: boolean } {
  if (!MEDIA.test(src)) return { src, unoptimized: false };
  const fixed = /^(\d+)px$/.exec(sizes.trim());
  const thumb = fixed !== null && Number(fixed[1]) <= THUMB_MAX_PX;
  return { src: thumb ? src.replace(/\.webp$/, "-thumb.webp") : src, unoptimized: true };
}
