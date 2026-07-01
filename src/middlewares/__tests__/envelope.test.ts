import type { Request, Response, NextFunction } from "express";
import { envelope } from "../envelope";

/**
 * Behavioural tests for the envelope middleware. We exercise it exactly the way
 * Express does — call `envelope(req, res, next)` with a minimal fake `res`, then
 * invoke the `res.ok` / `res.fail` helpers it installs and assert on the body and
 * status that reach `res.json` / `res.status`. We never reach into the module's
 * internals, so this survives any refactor that keeps the response contract (ADR-0006).
 */

interface FakeRes {
  statusCode: number;
  status: jest.Mock;
  json: jest.Mock;
  ok?: Response["ok"];
  fail?: Response["fail"];
}

/** Minimal stand-in for an Express Response that tracks statusCode + records json. */
const makeRes = (initialStatus = 200): FakeRes => {
  const res: FakeRes = {
    statusCode: initialStatus,
    // Express's res.status(code) mutates statusCode and returns `this` for chaining.
    status: jest.fn(function (this: FakeRes, code: number) {
      res.statusCode = code;
      return res;
    }),
    json: jest.fn(function (this: FakeRes) {
      return res;
    }),
  };
  return res;
};

/** Runs the middleware to install res.ok / res.fail, asserting next() was called once. */
const install = (res: FakeRes) => {
  const next = jest.fn() as unknown as NextFunction;
  envelope({} as Request, res as unknown as Response, next);
  expect(next).toHaveBeenCalledTimes(1);
};

describe("envelope middleware", () => {
  it("installs res.ok and res.fail then calls next()", () => {
    const res = makeRes();
    install(res);
    expect(typeof res.ok).toBe("function");
    expect(typeof res.fail).toBe("function");
  });

  describe("res.ok", () => {
    it("wraps data in a success envelope and defaults to 200", () => {
      const res = makeRes();
      install(res);

      const data = { id: "1", name: "Ada" };
      res.ok!(data);

      expect(res.statusCode).toBe(200);
      expect(res.json).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data,
        error: null,
      });
      // No meta key when none is supplied.
      expect(res.json.mock.calls[0][0]).not.toHaveProperty("meta");
    });

    it("includes meta when supplied (e.g. pagination)", () => {
      const res = makeRes();
      install(res);

      const data = [{ id: "1" }];
      const pagination = { total: 1, page: 1, pageSize: 20, totalPages: 1 };
      res.ok!(data, { pagination });

      expect(res.statusCode).toBe(200);
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data,
        error: null,
        meta: { pagination },
      });
    });

    it("respects a pre-set success status such as 201", () => {
      const res = makeRes(201);
      install(res);

      res.ok!({ created: true });

      // A controller-set 2xx status is preserved (status() is not forced to 200).
      expect(res.statusCode).toBe(201);
      expect(res.status).not.toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        success: true,
        data: { created: true },
        error: null,
      });
    });

    it("forces a sane 200 when the pre-set status is non-2xx", () => {
      const res = makeRes(404);
      install(res);

      res.ok!({ ok: true });

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.statusCode).toBe(200);
    });

    it("allows null data (data key present and null)", () => {
      const res = makeRes();
      install(res);

      res.ok!(null);

      const body = res.json.mock.calls[0][0];
      expect(body).toEqual({ success: true, data: null, error: null });
    });
  });

  describe("res.fail", () => {
    it("wraps a message in a failure envelope with the given status", () => {
      const res = makeRes();
      install(res);

      res.fail!("not found", 404);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.statusCode).toBe(404);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        data: null,
        error: "not found",
      });
    });

    it("defaults to status 400 when no status is provided", () => {
      const res = makeRes();
      install(res);

      res.fail!("bad request");

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.statusCode).toBe(400);
      expect(res.json).toHaveBeenCalledWith({
        success: false,
        data: null,
        error: "bad request",
      });
    });
  });
});
