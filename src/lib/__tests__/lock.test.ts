/**
 * Behavioral tests for `withLock` (src/lib/lock.ts).
 *
 * `withLock` is a thin, distributed-lock wrapper: it asks redlock to acquire a
 * lock on a key, runs the caller's `fn` while holding it, and releases the lock
 * in a `finally` block. The externally observable contract we pin here is:
 *
 *   1. The value `fn` resolves to is returned unchanged by `withLock`.
 *   2. The lock is acquired for the requested key/TTL before `fn` runs.
 *   3. The lock is ALWAYS released after `fn` settles — on success AND on throw.
 *   4. An error thrown by `fn` propagates to the caller (release does not swallow it).
 *   5. A failing `lock.release()` is non-fatal: `withLock` still returns `fn`'s value.
 *
 * We deliberately do NOT touch real Redis. `lock.ts` builds its `Redlock`
 * instance at import time from the shared ioredis client, so the cleanest seam
 * is the `redlock` package itself: we replace it with a fake `Redlock` class
 * whose `acquire` hands back a fake `Lock` with a jest.fn `release`. This keeps
 * the test at the public boundary (call `withLock`, observe return / throw /
 * release) and lets it survive any refactor that preserves that behavior.
 */

// Env must be valid BEFORE anything pulls in ../config/env (via ../config/redis),
// because env.ts calls process.exit(1) on an invalid environment at import time.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "x".repeat(32);
process.env.JWT_REFRESH_SECRET = "x".repeat(32);
process.env.SESSION_SECRET = "x".repeat(32);
process.env.DATABASE_URL = "postgresql://user:pass@localhost:5432/db?schema=public";

// --- Fake redlock ---------------------------------------------------------
// These live at module scope so each test can (re)program acquire/release and
// inspect how withLock drove them.
const releaseMock = jest.fn<Promise<void>, []>();
const acquireMock = jest.fn();

/** Real redlock's ResourceLockedError is referenced via `instanceof` in lock.ts. */
class FakeResourceLockedError extends Error {}

/**
 * Minimal stand-in for redlock's default export. Only the surface `lock.ts`
 * uses is implemented: `.on(...)` (for the error listener wired at import) and
 * `.acquire(...)` (delegated to the controllable mock).
 */
class FakeRedlock {
  on = jest.fn().mockReturnThis();
  acquire = (...args: unknown[]) => acquireMock(...args);
}

jest.mock("redlock", () => ({
  __esModule: true,
  default: FakeRedlock,
  ResourceLockedError: FakeResourceLockedError,
  ExecutionError: class FakeExecutionError extends Error {},
  Lock: class {},
}));

// The shared ioredis client would try to open a real connection on import; stub
// it so constructing FakeRedlock([redis], ...) has a harmless value to hold.
jest.mock("../../config/redis", () => ({
  __esModule: true,
  default: {},
  isRedisReady: () => false,
}));

// Imported after the mocks/env above are in place.
import { withLock } from "../lock";

/** A fresh fake Lock; `acquire` resolves to this unless a test overrides it. */
const makeFakeLock = () => ({ release: releaseMock });

beforeEach(() => {
  releaseMock.mockReset();
  releaseMock.mockResolvedValue(undefined);
  acquireMock.mockReset();
  acquireMock.mockResolvedValue(makeFakeLock());
});

describe("withLock", () => {
  it("returns the value fn resolves to", async () => {
    const result = await withLock("user:1:credit", async () => 42);
    expect(result).toBe(42);
  });

  it("acquires the lock for the given key before running fn, then releases it", async () => {
    const order: string[] = [];
    acquireMock.mockImplementation(async () => {
      order.push("acquire");
      return makeFakeLock();
    });
    releaseMock.mockImplementation(async () => {
      order.push("release");
    });

    await withLock("job:drain", async () => {
      order.push("fn");
      return "ok";
    });

    // Lock is acquired before fn runs and released after it settles.
    expect(order).toEqual(["acquire", "fn", "release"]);
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("passes the key (and default TTL) through to redlock.acquire", async () => {
    await withLock("payment:charge", async () => undefined);

    // First arg is the resource array [key]; second is the TTL in ms.
    const [resources, ttl] = acquireMock.mock.calls[0];
    expect(resources).toEqual(["payment:charge"]);
    expect(ttl).toBe(5000); // DEFAULT_TTL_MS
  });

  it("passes a caller-supplied TTL through to redlock.acquire", async () => {
    await withLock("payment:charge", async () => undefined, 12345);

    const [resources, ttl] = acquireMock.mock.calls[0];
    expect(resources).toEqual(["payment:charge"]);
    expect(ttl).toBe(12345);
  });

  it("releases the lock even when fn throws, and propagates the error", async () => {
    const boom = new Error("fn blew up");

    await expect(
      withLock("user:1:credit", async () => {
        throw boom;
      }),
    ).rejects.toBe(boom);

    // finally { lock.release() } must still have run.
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("does not run fn or release when the lock cannot be acquired", async () => {
    const acquireFailure = new Error("could not acquire lock");
    acquireMock.mockRejectedValue(acquireFailure);
    const fn = jest.fn(async () => "should-not-run");

    await expect(withLock("busy:key", fn)).rejects.toBe(acquireFailure);

    expect(fn).not.toHaveBeenCalled();
    expect(releaseMock).not.toHaveBeenCalled();
  });

  it("still returns fn's value when releasing the lock fails (best-effort release)", async () => {
    releaseMock.mockRejectedValue(new Error("release failed"));

    const result = await withLock("user:1:credit", async () => "value");

    // A failed release is swallowed (lock will expire on its TTL); the caller
    // still gets fn's result.
    expect(result).toBe("value");
    expect(releaseMock).toHaveBeenCalledTimes(1);
  });

  it("still propagates fn's error when releasing the lock also fails", async () => {
    const boom = new Error("fn blew up");
    releaseMock.mockRejectedValue(new Error("release failed"));

    // fn's error wins over the swallowed release error.
    await expect(
      withLock("user:1:credit", async () => {
        throw boom;
      }),
    ).rejects.toBe(boom);
  });
});
