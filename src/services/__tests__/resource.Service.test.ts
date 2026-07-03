import { prismaMock } from "../../../test/setup";
import { ResourceService } from "../resource.Service";
import { NotFoundError } from "../../utils/errors";

/**
 * Mocked-Prisma unit test for ResourceService — the canonical slice (ADR-0006
 * main suite). test/setup.ts installs prismaMock as the singleton globally.
 */

const sampleRow = {
  id: "00000000-0000-0000-0000-000000000001",
  ownerId: "owner-1",
  name: "Sample Resource",
  description: null,
  attachments: [] as string[],
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

describe("ResourceService.getById", () => {
  it("returns the row when it exists", async () => {
    prismaMock.resource.findUnique.mockResolvedValue(sampleRow);

    const result = await ResourceService.getById(sampleRow.id);

    expect(result).toEqual(sampleRow);
    expect(prismaMock.resource.findUnique).toHaveBeenCalledWith({
      where: { id: sampleRow.id },
    });
  });

  it("throws NotFoundError when the row is missing", async () => {
    prismaMock.resource.findUnique.mockResolvedValue(null);

    await expect(ResourceService.getById("missing")).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });
});

describe("ResourceService.list", () => {
  it("returns items and total, paginated", async () => {
    prismaMock.resource.findMany.mockResolvedValue([sampleRow]);
    prismaMock.resource.count.mockResolvedValue(1);

    const result = await ResourceService.list({ page: 1, pageSize: 20 });

    expect(result).toEqual({ data: [sampleRow], total: 1 });
    expect(prismaMock.resource.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0, take: 20 }),
    );
  });

  it("scopes by ownerId when provided", async () => {
    prismaMock.resource.findMany.mockResolvedValue([]);
    prismaMock.resource.count.mockResolvedValue(0);

    await ResourceService.list({ page: 1, pageSize: 20, ownerId: "owner-9" });

    expect(prismaMock.resource.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ ownerId: "owner-9" }),
      }),
    );
  });

  it("applies a case-insensitive OR search over name/description", async () => {
    prismaMock.resource.findMany.mockResolvedValue([]);
    prismaMock.resource.count.mockResolvedValue(0);

    await ResourceService.list({ page: 1, pageSize: 20, search: "widget" });

    expect(prismaMock.resource.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            { name: { contains: "widget", mode: "insensitive" } },
            { description: { contains: "widget", mode: "insensitive" } },
          ],
        }),
      }),
    );
  });

  it("computes skip from page and pageSize", async () => {
    prismaMock.resource.findMany.mockResolvedValue([]);
    prismaMock.resource.count.mockResolvedValue(0);

    await ResourceService.list({ page: 3, pageSize: 10 });

    expect(prismaMock.resource.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 20, take: 10 }),
    );
  });
});

describe("ResourceService.create", () => {
  it("creates a row owned by the caller", async () => {
    prismaMock.resource.create.mockResolvedValue(sampleRow);

    const result = await ResourceService.create("owner-1", {
      name: "Sample Resource",
    });

    expect(result).toEqual(sampleRow);
    expect(prismaMock.resource.create).toHaveBeenCalledWith({
      data: { name: "Sample Resource", ownerId: "owner-1" },
    });
  });
});

describe("ResourceService.update", () => {
  it("updates an existing row", async () => {
    prismaMock.resource.findUnique.mockResolvedValue(sampleRow);
    const updated = { ...sampleRow, name: "Renamed" };
    prismaMock.resource.update.mockResolvedValue(updated);

    const result = await ResourceService.update(sampleRow.id, {
      name: "Renamed",
    });

    expect(result).toEqual(updated);
    expect(prismaMock.resource.update).toHaveBeenCalledWith({
      where: { id: sampleRow.id },
      data: { name: "Renamed" },
    });
  });

  it("throws NotFoundError when the row does not exist", async () => {
    prismaMock.resource.findUnique.mockResolvedValue(null);

    await expect(
      ResourceService.update("missing", { name: "x" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(prismaMock.resource.update).not.toHaveBeenCalled();
  });
});

describe("ResourceService.remove", () => {
  it("deletes an existing row", async () => {
    prismaMock.resource.findUnique.mockResolvedValue(sampleRow);
    prismaMock.resource.delete.mockResolvedValue(sampleRow);

    await ResourceService.remove(sampleRow.id);

    expect(prismaMock.resource.delete).toHaveBeenCalledWith({
      where: { id: sampleRow.id },
    });
  });

  it("throws NotFoundError when the row does not exist", async () => {
    prismaMock.resource.findUnique.mockResolvedValue(null);

    await expect(ResourceService.remove("missing")).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(prismaMock.resource.delete).not.toHaveBeenCalled();
  });
});
