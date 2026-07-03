import { createCheckoutSchema } from "../transaction.Validator";

describe("createCheckoutSchema", () => {
  it("accepts a minimal valid payload (amount only)", () => {
    const result = createCheckoutSchema.safeParse({ amount: 1999 });
    expect(result.success).toBe(true);
  });

  it("accepts a full payload with resourceId and currency", () => {
    const result = createCheckoutSchema.safeParse({
      resourceId: "00000000-0000-0000-0000-000000000001",
      amount: 500,
      currency: "USD",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.currency).toBe("usd");
  });

  it("rejects a zero amount", () => {
    const result = createCheckoutSchema.safeParse({ amount: 0 });
    expect(result.success).toBe(false);
  });

  it("rejects a negative amount", () => {
    const result = createCheckoutSchema.safeParse({ amount: -100 });
    expect(result.success).toBe(false);
  });

  it("rejects a missing amount", () => {
    const result = createCheckoutSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it("rejects a currency that is not 3 letters", () => {
    const result = createCheckoutSchema.safeParse({
      amount: 100,
      currency: "usdollar",
    });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid resourceId (not a uuid)", () => {
    const result = createCheckoutSchema.safeParse({
      amount: 100,
      resourceId: "not-a-uuid",
    });
    expect(result.success).toBe(false);
  });
});
