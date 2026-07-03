import {
  createResourceSchema,
  updateResourceSchema,
  listResourceQuerySchema,
} from "../resource.Validator";

describe("createResourceSchema", () => {
  it("accepts a valid payload", () => {
    const result = createResourceSchema.safeParse({
      name: "My Resource",
      description: "optional text",
    });
    expect(result.success).toBe(true);
  });

  it("accepts a payload without description (optional)", () => {
    const result = createResourceSchema.safeParse({ name: "My Resource" });
    expect(result.success).toBe(true);
  });

  it("rejects an empty name", () => {
    const result = createResourceSchema.safeParse({ name: "" });
    expect(result.success).toBe(false);
  });

  it("rejects a missing name", () => {
    const result = createResourceSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it("rejects a name over 255 chars", () => {
    const result = createResourceSchema.safeParse({ name: "x".repeat(256) });
    expect(result.success).toBe(false);
  });

  it("trims whitespace from name", () => {
    const result = createResourceSchema.safeParse({ name: "  padded  " });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.name).toBe("padded");
  });
});

describe("updateResourceSchema", () => {
  it("accepts a partial update with one field", () => {
    const result = updateResourceSchema.safeParse({ name: "New name" });
    expect(result.success).toBe(true);
  });

  it("rejects an empty object (at least one field required)", () => {
    const result = updateResourceSchema.safeParse({});
    expect(result.success).toBe(false);
  });
});

describe("listResourceQuerySchema", () => {
  it("defaults page and pageSize when absent", () => {
    const result = listResourceQuerySchema.safeParse({});
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.page).toBe(1);
      expect(result.data.pageSize).toBe(20);
    }
  });

  it("coerces string query params to numbers", () => {
    const result = listResourceQuerySchema.safeParse({
      page: "2",
      pageSize: "50",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.page).toBe(2);
      expect(result.data.pageSize).toBe(50);
    }
  });

  it("rejects a pageSize over 100", () => {
    const result = listResourceQuerySchema.safeParse({ pageSize: "101" });
    expect(result.success).toBe(false);
  });

  it("rejects a non-positive page", () => {
    const result = listResourceQuerySchema.safeParse({ page: "0" });
    expect(result.success).toBe(false);
  });
});
