import { describe, expect, it } from "vitest";

import { isAuthorized, parseBasicAuthHeader, timingSafeEqual } from "@/lib/security/basic-auth";

const encode = (user: string, password: string) => `Basic ${btoa(`${user}:${password}`)}`;
const expected = { user: "demo", password: "un-mot-de-passe-long-1234" };

describe("Basic Auth de préproduction", () => {
  it("compare des chaînes en temps constant", () => {
    expect(timingSafeEqual("abc", "abc")).toBe(true);
    expect(timingSafeEqual("abc", "abd")).toBe(false);
    expect(timingSafeEqual("abc", "abcd")).toBe(false);
    expect(timingSafeEqual("", "")).toBe(true);
  });

  it("accepte uniquement les identifiants exacts", () => {
    expect(isAuthorized(encode("demo", expected.password), expected)).toBe(true);
    expect(isAuthorized(encode("demo", "mauvais"), expected)).toBe(false);
    expect(isAuthorized(encode("admin", expected.password), expected)).toBe(false);
  });

  it("rejette les en-têtes absents ou malformés", () => {
    expect(isAuthorized(null, expected)).toBe(false);
    expect(isAuthorized("Bearer abc", expected)).toBe(false);
    expect(isAuthorized("Basic !!!", expected)).toBe(false);
    expect(parseBasicAuthHeader(`Basic ${btoa("sans-separateur")}`)).toBeNull();
  });

  it("conserve les « : » contenus dans le mot de passe", () => {
    expect(parseBasicAuthHeader(encode("u", "a:b:c"))).toEqual({ user: "u", password: "a:b:c" });
  });
});
