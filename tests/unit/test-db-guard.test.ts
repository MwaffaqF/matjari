import { describe, expect, it } from "vitest";
import { assertTestDatabaseUrl } from "../setup/test-db-url";

describe("test database guard", () => {
  it("rejects a URL whose database is not *_test", () => {
    expect(() => assertTestDatabaseUrl("postgresql://postgres:postgres@localhost:5432/matjari")).toThrow(/_test/);
  });
  it("rejects a missing URL", () => {
    expect(() => assertTestDatabaseUrl(undefined)).toThrow(/not set/);
  });
  it("accepts a *_test database", () => {
    const url = "postgresql://postgres:postgres@localhost:5432/matjari_test";
    expect(assertTestDatabaseUrl(url)).toBe(url);
  });
  it("is satisfied by the URL the worker uses (DATABASE_URL)", () => {
    expect(() => assertTestDatabaseUrl(process.env.DATABASE_URL)).not.toThrow();
  });
});
