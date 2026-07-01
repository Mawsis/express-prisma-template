/**
 * Critical-path smoke tests (ADR-0006 safety net).
 *
 * These run against a REAL Postgres + Redis (not the mocked main suite) so they
 * catch wiring/query/ownership bugs that mocks cannot. They exercise the paths
 * that matter most: health, auth register+login, the Resource CRUD slice, and the
 * generic ownership guard.
 *
 * Requires a running Postgres/Redis and a real DATABASE_URL with migrations applied.
 * Run with: npm run test:smoke
 */
import request from "supertest";
import type { Express } from "express";

let app: Express;
let prisma: typeof import("../src/config/prisma").default;

// Unique email suffix per run so reruns don't collide (real test file — Date.now OK).
const suffix = `${Date.now()}`;
const userA = {
  name: "Alice",
  email: `alice-${suffix}@example.com`,
  password: "password123",
};
const userB = {
  name: "Bob",
  email: `bob-${suffix}@example.com`,
  password: "password123",
};

let tokenA = "";
let tokenB = "";
let resourceId = "";

beforeAll(async () => {
  // Import after env is present so config/env validation passes.
  app = (await import("../src/server")).app;
  prisma = (await import("../src/config/prisma")).default;
});

afterAll(async () => {
  // Clean up the two users (cascades to their resources/transactions).
  await prisma.user.deleteMany({
    where: { email: { in: [userA.email, userB.email] } },
  });
  await prisma.$disconnect();
});

describe("health", () => {
  it("reports db and redis reachability in the standard envelope", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      success: true,
      error: null,
      data: { db: expect.any(Boolean), redis: expect.any(Boolean) },
    });
    // In the smoke environment the DB must be reachable.
    expect(res.body.data.db).toBe(true);
  });
});

describe("auth", () => {
  it("registers a new user and returns an access token", async () => {
    const res = await request(app).post("/auth/register").send(userA);
    expect([200, 201]).toContain(res.status);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    tokenA = res.body.data.accessToken;
  });

  it("logs in and returns a token", async () => {
    await request(app).post("/auth/register").send(userB);
    const res = await request(app)
      .post("/auth/login")
      .send({ email: userB.email, password: userB.password });
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toEqual(expect.any(String));
    tokenB = res.body.data.accessToken;
  });

  it("rejects a wrong password with an enveloped error", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ email: userA.email, password: "wrongpassword" });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toEqual(expect.any(String));
  });

  it("rejects an unauthenticated /auth/me", async () => {
    const res = await request(app).get("/auth/me");
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });
});

describe("resource CRUD + ownership", () => {
  it("creates a resource owned by the caller", async () => {
    const res = await request(app)
      .post("/resources")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ name: "Alice's thing", description: "hello" });
    expect([200, 201]).toContain(res.status);
    expect(res.body.success).toBe(true);
    expect(res.body.data.name).toBe("Alice's thing");
    resourceId = res.body.data.id;
  });

  it("lists resources in an enveloped, paginated response", async () => {
    const res = await request(app)
      .get("/resources")
      .set("Authorization", `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data)).toBe(true);
  });

  it("lets the owner update their resource", async () => {
    const res = await request(app)
      .patch(`/resources/${resourceId}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ name: "renamed" });
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe("renamed");
  });

  it("FORBIDS a different user from updating someone else's resource", async () => {
    const res = await request(app)
      .patch(`/resources/${resourceId}`)
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ name: "hijacked" });
    expect(res.status).toBe(403);
    expect(res.body.success).toBe(false);
  });

  it("lets the owner delete their resource", async () => {
    const res = await request(app)
      .delete(`/resources/${resourceId}`)
      .set("Authorization", `Bearer ${tokenA}`);
    expect([200, 204]).toContain(res.status);
  });
});
