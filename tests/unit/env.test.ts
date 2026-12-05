import { describe, expect, it } from "vitest";
import { parseEnv } from "@/server/env";

describe("parseEnv", () => {
  it("throws when ROOT_DOMAIN is missing", () => {
    expect(() => parseEnv({ DATABASE_URL: "postgres://x", AUDIT_SALT: "0123456789abcdef", NODE_ENV: "test" })).toThrow(/ROOT_DOMAIN/);
  });
  it("parses a valid environment", () => {
    expect(
      parseEnv({ DATABASE_URL: "postgres://x", ROOT_DOMAIN: "matjari.localhost:3000", AUDIT_SALT: "0123456789abcdef", NODE_ENV: "test" }).ROOT_DOMAIN,
    ).toBe("matjari.localhost:3000");
  });
  it("throws when AUDIT_SALT is missing or too short", () => {
    const base = { DATABASE_URL: "postgres://x", ROOT_DOMAIN: "a.b", NODE_ENV: "test" };
    expect(() => parseEnv(base)).toThrow(/AUDIT_SALT/);
    expect(() => parseEnv({ ...base, AUDIT_SALT: "short" })).toThrow(/AUDIT_SALT/);
  });
  it("TRUSTED_PROXY_HOPS defaults to 0 and must be a non-negative integer", () => {
    const base = { DATABASE_URL: "postgres://x", ROOT_DOMAIN: "a.b", AUDIT_SALT: "0123456789abcdef", NODE_ENV: "test" };
    expect(parseEnv(base).TRUSTED_PROXY_HOPS).toBe(0);
    expect(parseEnv({ ...base, TRUSTED_PROXY_HOPS: "2" }).TRUSTED_PROXY_HOPS).toBe(2);
    expect(() => parseEnv({ ...base, TRUSTED_PROXY_HOPS: "-1" })).toThrow(/TRUSTED_PROXY_HOPS/);
    expect(() => parseEnv({ ...base, TRUSTED_PROXY_HOPS: "1.5" })).toThrow(/TRUSTED_PROXY_HOPS/);
  });
  it("TRUSTED_PROXY_HOPS is required in production", () => {
    const prod = { DATABASE_URL: "postgres://x", ROOT_DOMAIN: "a.b", AUDIT_SALT: "0123456789abcdef", NODE_ENV: "production" };
    expect(() => parseEnv(prod)).toThrow(/TRUSTED_PROXY_HOPS/);
    expect(() => parseEnv({ ...prod, TRUSTED_PROXY_HOPS: "" })).toThrow(/TRUSTED_PROXY_HOPS/);
    expect(parseEnv({ ...prod, TRUSTED_PROXY_HOPS: "0" }).TRUSTED_PROXY_HOPS).toBe(0);
    expect(parseEnv({ ...prod, TRUSTED_PROXY_HOPS: "1" }).TRUSTED_PROXY_HOPS).toBe(1);
  });
  it("TRUSTED_PROXY_HOPS defaults to 0 in development", () => {
    const dev = { DATABASE_URL: "postgres://x", ROOT_DOMAIN: "a.b", AUDIT_SALT: "0123456789abcdef" };
    expect(parseEnv(dev).TRUSTED_PROXY_HOPS).toBe(0);
  });
  it("PREVIEW_PATH_ROUTING is a boolean from \"true\"/\"false\", default false", () => {
    const base = { DATABASE_URL: "postgres://x", ROOT_DOMAIN: "a.b", AUDIT_SALT: "0123456789abcdef", NODE_ENV: "test" };
    expect(parseEnv(base).PREVIEW_PATH_ROUTING).toBe(false);
    expect(parseEnv({ ...base, PREVIEW_PATH_ROUTING: "" }).PREVIEW_PATH_ROUTING).toBe(false);
    expect(parseEnv({ ...base, PREVIEW_PATH_ROUTING: "false" }).PREVIEW_PATH_ROUTING).toBe(false);
    expect(parseEnv({ ...base, PREVIEW_PATH_ROUTING: "true" }).PREVIEW_PATH_ROUTING).toBe(true);
    expect(() => parseEnv({ ...base, PREVIEW_PATH_ROUTING: "yes" })).toThrow(/PREVIEW_PATH_ROUTING/);
  });
});

describe("STORAGE_DRIVER", () => {
  const base = { DATABASE_URL: "postgres://x", ROOT_DOMAIN: "r.test", AUDIT_SALT: "0123456789abcdef" };
  it("defaults per environment", () => {
    expect(parseEnv({ ...base, NODE_ENV: "test" }).STORAGE_DRIVER).toBe("memory");
    expect(parseEnv({ ...base, NODE_ENV: "development" }).STORAGE_DRIVER).toBe("local");
    expect(parseEnv({ ...base, NODE_ENV: "production", TRUSTED_PROXY_HOPS: "1" }).STORAGE_DRIVER).toBe("vercel-blob");
  });
  it("refuses local and memory storage in production", () => {
    expect(() => parseEnv({ ...base, NODE_ENV: "production", TRUSTED_PROXY_HOPS: "1", STORAGE_DRIVER: "local" })).toThrow(/STORAGE_DRIVER/);
    expect(() => parseEnv({ ...base, NODE_ENV: "production", TRUSTED_PROXY_HOPS: "1", STORAGE_DRIVER: "memory" })).toThrow(/STORAGE_DRIVER/);
  });
});
