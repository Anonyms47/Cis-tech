import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { PERMISSIONS } from "@/server/auth/permissions";

const sql = readFileSync(
  new URL("../../supabase/migrations/20261209100100_rbac_profiles.sql", import.meta.url),
  "utf8",
);

describe("permissions TypeScript ↔ base de données", () => {
  it("la liste TypeScript correspond exactement au référentiel SQL", () => {
    const block = sql.slice(
      sql.indexOf("insert into public.permissions"),
      sql.indexOf("insert into public.roles"),
    );
    const fromSql = [...block.matchAll(/\('([a-z]+\.[a-z_]+)',/g)].map((m) => m[1]);
    expect([...fromSql].sort()).toEqual([...PERMISSIONS].sort());
  });
});
