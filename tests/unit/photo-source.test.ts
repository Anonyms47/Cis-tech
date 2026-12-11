import { describe, expect, it } from "vitest";

import { photoSource } from "@/features/catalog/media/source";

const MEDIA = "/media/1a635b29-c916-4016-a8fc-0bd2ddaa0ae6.webp";

describe("photoSource (D-055)", () => {
  it("photo relevée : optimiseur conservé", () => {
    expect(photoSource("/images/catalog/x.jpg", "80px")).toEqual({
      src: "/images/catalog/x.jpg",
      unoptimized: false,
    });
  });

  it("photo envoyée : servie telle quelle, miniature pour les petites tailles fixes", () => {
    expect(photoSource(MEDIA, "(min-width: 1024px) 50vw, 100vw")).toEqual({
      src: MEDIA,
      unoptimized: true,
    });
    expect(photoSource(MEDIA, "80px")).toEqual({
      src: MEDIA.replace(".webp", "-thumb.webp"),
      unoptimized: true,
    });
    expect(photoSource(MEDIA, "256px").src).toBe(MEDIA);
  });

  it("chemin inattendu sous /media : traité comme une source ordinaire", () => {
    expect(photoSource("/media/../secret.webp", "80px").unoptimized).toBe(false);
  });
});
