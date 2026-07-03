import { generateOpenApiDocument } from "../openapi";

describe("generateOpenApiDocument", () => {
  it("generates a valid OpenAPI 3.0 document", () => {
    const doc = generateOpenApiDocument();

    expect(doc.openapi).toBe("3.0.0");
    expect(doc.info.title).toBe("Express Prisma Template API");
  });

  it("documents the resources paths", () => {
    const doc = generateOpenApiDocument();

    expect(doc.paths).toHaveProperty("/resources");
    expect(doc.paths?.["/resources"]).toHaveProperty("get");
    expect(doc.paths?.["/resources"]).toHaveProperty("post");
    expect(doc.paths).toHaveProperty("/resources/{id}");
  });

  it("documents the auth paths", () => {
    const doc = generateOpenApiDocument();

    expect(doc.paths).toHaveProperty("/auth/register");
    expect(doc.paths).toHaveProperty("/auth/login");
    expect(doc.paths).toHaveProperty("/auth/me");
  });

  it("documents the transactions paths", () => {
    const doc = generateOpenApiDocument();

    expect(doc.paths).toHaveProperty("/transactions");
    expect(doc.paths).toHaveProperty("/transactions/checkout");
    expect(doc.paths).toHaveProperty("/transactions/{id}");
  });

  it("registers bearer and cookie security schemes", () => {
    const doc = generateOpenApiDocument();

    expect(doc.components?.securitySchemes).toHaveProperty("bearerAuth");
    expect(doc.components?.securitySchemes).toHaveProperty("cookieAuth");
  });
});
