import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { validate } from "../validate";
import { ValidationError } from "../../utils/errors";

/**
 * Behavioral tests for the validate() middleware: on a valid payload it replaces
 * req[source] with the parsed value and calls next() with no error; on an
 * invalid payload it calls next(ValidationError) without mutating req[source].
 */

const schema = z.object({
  name: z.string().min(1),
  age: z.coerce.number().int().positive(),
});

function buildReq(body: unknown): Request {
  return { body, query: {}, params: {} } as unknown as Request;
}

const res = {} as Response;

describe("validate", () => {
  it("calls next() with no error and replaces req.body with the parsed value", () => {
    const req = buildReq({ name: "Ada", age: "30" });
    const next = jest.fn() as unknown as NextFunction;

    validate(schema)(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
    expect(req.body).toEqual({ name: "Ada", age: 30 });
  });

  it("passes a ValidationError to next() on an invalid payload", () => {
    const req = buildReq({ name: "", age: -1 });
    const next = jest.fn() as unknown as NextFunction;

    validate(schema)(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith(expect.any(ValidationError));
  });

  it("does not mutate req.body on failure", () => {
    const original = { name: "", age: -1 };
    const req = buildReq(original);
    const next = jest.fn() as unknown as NextFunction;

    validate(schema)(req, res, next);

    expect(req.body).toBe(original);
  });

  it("includes a path-prefixed message for each failing field", () => {
    const req = buildReq({ name: "", age: "not-a-number" });
    const next = jest.fn() as unknown as NextFunction;

    validate(schema)(req, res, next);

    const err = (next as jest.Mock).mock.calls[0][0] as ValidationError;
    expect(err.errors.some((m) => m.startsWith("name:"))).toBe(true);
    expect(err.errors.some((m) => m.startsWith("age:"))).toBe(true);
  });

  it("validates req.query when source is 'query'", () => {
    const querySchema = z.object({ page: z.coerce.number().default(1) });
    const req = { body: {}, query: { page: "2" }, params: {} } as unknown as Request;
    const next = jest.fn() as unknown as NextFunction;

    validate(querySchema, "query")(req, res, next);

    expect(next).toHaveBeenCalledWith();
    expect(req.query).toEqual({ page: 2 });
  });
});
