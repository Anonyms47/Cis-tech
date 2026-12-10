import { describe, expect, it } from "vitest";

import { isAbortedRscPrefetch } from "../e2e/support/page-errors";

const PAGE = "http://localhost:3100/panier";

describe("filtre des préchargements RSC annulés par WebKit (tests E2E)", () => {
  it("ignore uniquement un préchargement RSC de la même origine", () => {
    expect(
      isAbortedRscPrefetch(
        "Fetch API cannot load http://localhost:3100/boutique?_rsc=yiZB due to access control checks.",
        PAGE,
      ),
    ).toBe(true);
  });

  it("garde les autres erreurs : autre origine, requête non RSC, exception applicative", () => {
    expect(
      isAbortedRscPrefetch(
        "Fetch API cannot load https://evil.example/x?_rsc=1 due to access control checks.",
        PAGE,
      ),
    ).toBe(false);
    expect(
      isAbortedRscPrefetch(
        "Fetch API cannot load http://localhost:3100/api/x due to access control checks.",
        PAGE,
      ),
    ).toBe(false);
    expect(isAbortedRscPrefetch("TypeError: undefined is not an object", PAGE)).toBe(false);
    expect(isAbortedRscPrefetch("x?_rsc=1 due to access control checks.", "about:blank")).toBe(
      false,
    );
  });
});
