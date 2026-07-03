import { resourceTransform, ResourceRow } from "../resource.Transform";
import { transactionTransform } from "../transaction.Transform";
import { userTransform, UserSource } from "../user.Transform";
import { Role, Transaction, TransactionStatus } from "@prisma/client";

describe("resourceTransform", () => {
  it("maps a Prisma row to the public DTO shape", () => {
    const row: ResourceRow = {
      id: "res-1",
      ownerId: "owner-1",
      name: "A resource",
      description: "some text",
      attachments: ["key1.png"],
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    };

    expect(resourceTransform(row)).toEqual({
      id: "res-1",
      name: "A resource",
      description: "some text",
      attachments: ["key1.png"],
      ownerId: "owner-1",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
  });

  it("passes through a null description", () => {
    const row: ResourceRow = {
      id: "res-2",
      ownerId: "owner-1",
      name: "No description",
      description: null,
      attachments: [],
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    };

    expect(resourceTransform(row).description).toBeNull();
  });
});

describe("transactionTransform", () => {
  it("maps a Prisma Transaction row to the public entity, ISO-stringifying dates", () => {
    const tx: Transaction = {
      id: "tx-1",
      userId: "user-1",
      resourceId: "res-1",
      amount: 1999,
      currency: "usd",
      status: TransactionStatus.PENDING,
      stripeSessionId: "sess_123",
      receiptUrl: null,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-02T00:00:00.000Z"),
    };

    expect(transactionTransform(tx)).toEqual({
      id: "tx-1",
      userId: "user-1",
      resourceId: "res-1",
      amount: 1999,
      currency: "usd",
      status: TransactionStatus.PENDING,
      stripeSessionId: "sess_123",
      receiptUrl: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    });
  });
});

describe("userTransform", () => {
  it("strips sensitive fields, keeping only id/name/email/role", () => {
    const source: UserSource = {
      id: "user-1",
      name: "Ada",
      email: "ada@example.com",
      role: Role.USER,
    };

    expect(userTransform(source)).toEqual({
      id: "user-1",
      name: "Ada",
      email: "ada@example.com",
      role: Role.USER,
    });
  });

  it("does not leak extra fields present on a wider source object", () => {
    const source = {
      id: "user-1",
      name: "Ada",
      email: "ada@example.com",
      role: Role.ADMIN,
      password: "hashed",
      resetToken: "secret",
    };

    const result = userTransform(source);
    expect(result).not.toHaveProperty("password");
    expect(result).not.toHaveProperty("resetToken");
  });
});
