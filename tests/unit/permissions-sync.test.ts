import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { PERMISSIONS } from "@/server/auth/permissions";

const dir = new URL("../../supabase/migrations/", import.meta.url);

/** Codes insérés dans `public.permissions`, toutes migrations confondues. */
function permissionsFromMigrations(): string[] {
  const codes = new Set<string>();
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql"))) {
    const sql = readFileSync(new URL(file, dir), "utf8");
    for (const match of sql.matchAll(/insert into public\.permissions[^;]*;/g)) {
      for (const code of match[0].matchAll(/\('([a-z]+\.[a-z_]+)',/g)) codes.add(code[1] ?? "");
    }
  }
  return [...codes].sort();
}

describe("permissions TypeScript ↔ base de données", () => {
  it("la liste TypeScript correspond exactement au référentiel SQL (toutes migrations)", () => {
    const fromSql = permissionsFromMigrations();
    expect(fromSql).toContain("payments.refund");
    expect(fromSql).toEqual([...PERMISSIONS].sort());
  });
});
