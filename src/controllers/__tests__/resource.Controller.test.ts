import type { Request, Response } from "express";
import {
  listResources,
  getResource,
  createResource,
  updateResource,
  deleteResource,
} from "../resource.Controller";
import { ResourceService } from "../../services/resource.Service";
import { AuthenticationError, NotFoundError } from "../../utils/errors";

/**
 * Direct handler-invocation tests: the service is mocked, req/res are stubs
 * exposing the same surface envelope.ts installs (res.ok/res.fail/res.status),
 * and we assert on what the controller called, not on Express internals. The
 * app is never booted here (see docs/adr/0006 — that is what smoke tests are
 * for); this is the main mocked suite.
 */
jest.mock("../../services/resource.Service");

const sampleRow = {
  id: "res-1",
  ownerId: "owner-1",
  name: "A resource",
  description: null,
  attachments: [] as string[],
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

function buildRes(): Response {
  const res: Partial<Response> = {};
  res.status = jest.fn().mockReturnValue(res);
  res.ok = jest.fn().mockReturnValue(res);
  res.fail = jest.fn().mockReturnValue(res);
  return res as Response;
}

describe("listResources", () => {
  it("responds with transformed data and pagination meta", async () => {
    (ResourceService.list as jest.Mock).mockResolvedValue({
      data: [sampleRow],
      total: 1,
    });
    const req = { query: { page: 1, pageSize: 20 } } as unknown as Request;
    const res = buildRes();

    await listResources(req, res, jest.fn());

    expect(res.ok).toHaveBeenCalledWith(
      [expect.objectContaining({ id: "res-1" })],
      { pagination: { total: 1, page: 1, pageSize: 20, totalPages: 1 } },
    );
  });
});

describe("getResource", () => {
  it("responds with the transformed resource", async () => {
    (ResourceService.getById as jest.Mock).mockResolvedValue(sampleRow);
    const req = { params: { id: "res-1" } } as unknown as Request;
    const res = buildRes();

    await getResource(req, res, jest.fn());

    expect(res.ok).toHaveBeenCalledWith(
      expect.objectContaining({ id: "res-1" }),
    );
  });

  it("propagates NotFoundError from the service via asyncHandler", async () => {
    (ResourceService.getById as jest.Mock).mockRejectedValue(
      new NotFoundError("Resource not found"),
    );
    const req = { params: { id: "missing" } } as unknown as Request;
    const res = buildRes();
    const next = jest.fn();

    await getResource(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(NotFoundError));
  });
});

describe("createResource", () => {
  it("throws AuthenticationError when req.user is absent", async () => {
    const req = { body: { name: "x" }, user: undefined } as unknown as Request;
    const res = buildRes();
    const next = jest.fn();

    await createResource(req, res, next);

    expect(next).toHaveBeenCalledWith(expect.any(AuthenticationError));
  });

  it("creates the resource for the authenticated owner and responds 201", async () => {
    (ResourceService.create as jest.Mock).mockResolvedValue(sampleRow);
    const req = {
      body: { name: "A resource" },
      user: { id: "owner-1" },
    } as unknown as Request;
    const res = buildRes();

    await createResource(req, res, jest.fn());

    expect(ResourceService.create).toHaveBeenCalledWith("owner-1", {
      name: "A resource",
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.ok).toHaveBeenCalledWith(
      expect.objectContaining({ id: "res-1" }),
    );
  });
});

describe("updateResource", () => {
  it("updates and responds with the transformed row", async () => {
    const updated = { ...sampleRow, name: "Renamed" };
    (ResourceService.update as jest.Mock).mockResolvedValue(updated);
    const req = {
      params: { id: "res-1" },
      body: { name: "Renamed" },
    } as unknown as Request;
    const res = buildRes();

    await updateResource(req, res, jest.fn());

    expect(ResourceService.update).toHaveBeenCalledWith("res-1", {
      name: "Renamed",
    });
    expect(res.ok).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Renamed" }),
    );
  });
});

describe("deleteResource", () => {
  it("removes the resource and responds with its id", async () => {
    (ResourceService.remove as jest.Mock).mockResolvedValue(undefined);
    const req = { params: { id: "res-1" } } as unknown as Request;
    const res = buildRes();

    await deleteResource(req, res, jest.fn());

    expect(ResourceService.remove).toHaveBeenCalledWith("res-1");
    expect(res.ok).toHaveBeenCalledWith({ id: "res-1" });
  });
});
