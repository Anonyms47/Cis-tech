import sharp from "sharp";
import { describe, expect, it } from "vitest";

import {
  PHOTO_MAX_BYTES,
  PhotoError,
  processProductPhoto,
  sniffImageKind,
} from "@/features/catalog/media/process";

const photo = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#4a6fa5" } });

describe("photos produits — traitement (D-055)", () => {
  it("reconnaît la signature réelle, pas l'extension", async () => {
    expect(sniffImageKind(await photo(10, 10).jpeg().toBuffer())).toBe("jpeg");
    expect(sniffImageKind(await photo(10, 10).png().toBuffer())).toBe("png");
    expect(sniffImageKind(await photo(10, 10).webp().toBuffer())).toBe("webp");
    expect(sniffImageKind(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(sniffImageKind(Buffer.from("GIF89a"))).toBeNull();
    expect(sniffImageKind(new Uint8Array())).toBeNull();
  });

  it("réencode en WebP borné à 1600 px, miniature 400 px, sans EXIF ni GPS", async () => {
    const input = await photo(3000, 2000)
      .withExif({ IFD0: { Artist: "Auteur", Copyright: "Test" }, IFD3: { GPSLatitudeRef: "N" } })
      .jpeg()
      .toBuffer();
    expect((await sharp(input).metadata()).exif).toBeDefined();

    const { main, thumb } = await processProductPhoto(input);
    const mainMeta = await sharp(main.bytes).metadata();
    expect(mainMeta.format).toBe("webp");
    expect([main.width, main.height]).toEqual([1600, 1067]);
    expect([mainMeta.width, mainMeta.height]).toEqual([1600, 1067]);
    expect(mainMeta.exif).toBeUndefined();
    expect(mainMeta.icc).toBeUndefined();
    expect([thumb.width, thumb.height]).toEqual([400, 267]);
    expect(main.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(main.bytes.length).toBeLessThan(2_000_000);
  });

  it("n'agrandit pas une petite photo et applique l'orientation", async () => {
    const input = await photo(300, 200).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    const { main } = await processProductPhoto(input);
    // Orientation 6 : rotation de 90°, largeur et hauteur échangées.
    expect([main.width, main.height]).toEqual([200, 300]);
  });

  it("refuse SVG, faux JPEG, image trop petite, animée ou trop lourde", async () => {
    await expect(
      processProductPhoto(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>")),
    ).rejects.toBeInstanceOf(PhotoError);
    // En-tête JPEG suivi de contenu PNG : le décodeur ne confirme pas la signature.
    const png = await photo(300, 300).png().toBuffer();
    await expect(
      processProductPhoto(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), png])),
    ).rejects.toBeInstanceOf(PhotoError);
    await expect(processProductPhoto(await photo(150, 400).jpeg().toBuffer())).rejects.toThrow(
      /trop petite/,
    );
    const frame = (background: string) =>
      sharp({ create: { width: 300, height: 300, channels: 3, background } })
        .png()
        .toBuffer();
    const animated = await sharp([await frame("#000"), await frame("#fff")], {
      join: { animated: true },
    })
      .webp()
      .toBuffer();
    await expect(processProductPhoto(animated)).rejects.toThrow(/animées/);
    await expect(processProductPhoto(Buffer.alloc(PHOTO_MAX_BYTES + 1, 0xff))).rejects.toThrow(
      /trop lourde/,
    );
    await expect(processProductPhoto(Buffer.alloc(0))).rejects.toThrow(/vide/);
  });
});
