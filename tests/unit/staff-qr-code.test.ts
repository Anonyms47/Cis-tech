import { describe, expect, it } from "vitest";

import { toSvgDataUri } from "@/features/staff/qr-code";

const svg =
  '<?xml version="1.0"?>\n<svg width="10" height="10" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="3" height="3" /></svg>';

describe("toSvgDataUri (QR code TOTP de Supabase Auth)", () => {
  it("ré-encode en base64 le SVG brut renvoyé par Supabase", () => {
    const out = toSvgDataUri(`data:image/svg+xml;utf-8,${svg}`);
    expect(out).toMatch(/^data:image\/svg\+xml;base64,/);
    const decoded = Buffer.from(out!.split(",")[1]!, "base64").toString("utf8");
    expect(decoded).toBe(svg);
  });

  it("décode un SVG encodé en URL avant de le ré-encoder", () => {
    const out = toSvgDataUri(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    expect(Buffer.from(out!.split(",")[1]!, "base64").toString("utf8")).toBe(svg);
  });

  it("laisse passer une forme déjà en base64", () => {
    const b64 = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
    expect(toSvgDataUri(b64)).toBe(b64);
  });

  it("refuse toute autre forme", () => {
    expect(toSvgDataUri("https://exemple.invalid/qr.svg")).toBeNull();
    expect(toSvgDataUri("data:text/html;utf-8,<svg></svg>")).toBeNull();
    expect(toSvgDataUri("data:image/svg+xml;utf-8,<script>alert(1)</script>")).toBeNull();
  });
});
