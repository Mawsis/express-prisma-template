/**
 * Unit tests for src/utils/transform.ts — the overloaded transform() helper that
 * shapes a single entity, maps an array, or passes through nullish values as
 * null. Tested through the public interface only (ADR-0006).
 */

// Set env vars before importing app code, in case any transitive import parses
// the env schema at module load (see src/config/env.ts).
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "a".repeat(32);
process.env.JWT_REFRESH_SECRET = "b".repeat(32);
process.env.SESSION_SECRET = "c".repeat(32);
process.env.DATABASE_URL = "postgres://user:pass@localhost:5432/testdb";

import { transform } from "../transform";

interface Row {
  id: number;
  secret: string;
}

interface Shaped {
  id: number;
}

const shape = (row: Row): Shaped => ({ id: row.id });

describe("transform", () => {
  it("shapes a single entity through the transformer", () => {
    const row: Row = { id: 1, secret: "hidden" };

    const result = transform(row, shape);

    expect(result).toEqual({ id: 1 });
    // The raw row is not leaked.
    expect(result).not.toHaveProperty("secret");
  });

  it("maps an array of entities through the transformer", () => {
    const rows: Row[] = [
      { id: 1, secret: "a" },
      { id: 2, secret: "b" },
      { id: 3, secret: "c" },
    ];

    const result = transform(rows, shape);

    expect(result).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
  });

  it("returns an empty array for an empty array input", () => {
    expect(transform([] as Row[], shape)).toEqual([]);
  });

  it("returns null for null input", () => {
    expect(transform(null, shape)).toBeNull();
  });

  it("returns null for undefined input", () => {
    expect(transform(undefined, shape)).toBeNull();
  });

  it("does not invoke the transformer for nullish input", () => {
    const spy = jest.fn(shape);

    transform(null, spy);
    transform(undefined, spy);

    expect(spy).not.toHaveBeenCalled();
  });

  it("applies the transformer exactly once per array element", () => {
    const spy = jest.fn(shape);
    const rows: Row[] = [
      { id: 1, secret: "a" },
      { id: 2, secret: "b" },
    ];

    transform(rows, spy);

    expect(spy).toHaveBeenCalledTimes(2);
  });
});
