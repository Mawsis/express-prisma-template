/**
 * Plop scaffolding CLI (ADR-0003).
 *
 * The template ships a code generator so vertical slices are always produced the
 * same way an AI would hand-write them — same file names, same layer boundaries,
 * same frozen contracts. The hard part is not emitting files but INJECTION:
 * mounting a new router into src/routes/index.ts and appending a Prisma model
 * into prisma/schema.prisma at anchor comments without clobbering them. Plop
 * treats that as a first-class `append` action.
 *
 * Generators:
 *   feature     full vertical slice (route + controller + service + validator +
 *               transform + test) mounted into src/routes/index.ts
 *   route       single Route layer stub
 *   middleware  single middleware stub
 *   validator   single Validator layer stub
 *   model       appends a Prisma model to prisma/schema.prisma
 *
 * Run via the npm wrapper so the interface stays `npm run gen ...`.
 *
 * CommonJS: package.json has no "type":"module", so a .js plopfile is CJS. Plop 4
 * loads it through node-plop. `module.exports` receives the plop API object.
 *
 * @param {import("plop").NodePlopAPI} plop
 */
module.exports = function (plop) {
  // ---------------------------------------------------------------------------
  // Helpers — casing + naive pluralization. Registered so the .hbs templates can
  // derive every identifier shape (PascalCase type, camelCase var, kebab route)
  // from the single `name` answer.
  // ---------------------------------------------------------------------------
  const words = (str) =>
    String(str)
      // split camelCase / PascalCase boundaries
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      // split any non-alphanumeric run
      .split(/[^a-zA-Z0-9]+/)
      .filter(Boolean);

  const pascalCase = (str) =>
    words(str)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join("");

  const camelCase = (str) => {
    const p = pascalCase(str);
    return p.charAt(0).toLowerCase() + p.slice(1);
  };

  const kebabCase = (str) => words(str).join("-").toLowerCase();

  /** Naive English pluralization (simple +s, with a few common endings). */
  const pluralize = (str) => {
    const s = String(str);
    if (/[^aeiou]y$/i.test(s)) return s.replace(/y$/i, "ies");
    if (/(s|x|z|ch|sh)$/i.test(s)) return `${s}es`;
    return `${s}s`;
  };

  plop.setHelper("pascalCase", pascalCase);
  plop.setHelper("camelCase", camelCase);
  plop.setHelper("kebabCase", kebabCase);
  plop.setHelper("pluralize", pluralize);

  // ---------------------------------------------------------------------------
  // Shared prompt — every generator that takes a feature/layer name reuses this.
  // ---------------------------------------------------------------------------
  const namePrompt = {
    type: "input",
    name: "name",
    message: "Name (singular, e.g. 'invoice' or 'blog post'):",
    validate: (value) =>
      /.+/.test((value || "").trim()) ? true : "name is required",
  };

  // ===========================================================================
  // feature — the full vertical slice
  // ===========================================================================
  plop.setGenerator("feature", {
    description: "Full vertical slice: route + controller + service + validator + transform + test",
    prompts: [namePrompt],
    actions: () => {
      const base = "src";
      return [
        {
          type: "add",
          path: `${base}/routes/{{camelCase name}}.Route.ts`,
          templateFile: "plop-templates/feature/Route.ts.hbs",
        },
        {
          type: "add",
          path: `${base}/controllers/{{camelCase name}}.Controller.ts`,
          templateFile: "plop-templates/feature/Controller.ts.hbs",
        },
        {
          type: "add",
          path: `${base}/services/{{camelCase name}}.Service.ts`,
          templateFile: "plop-templates/feature/Service.ts.hbs",
        },
        {
          type: "add",
          path: `${base}/validators/{{camelCase name}}.Validator.ts`,
          templateFile: "plop-templates/feature/Validator.ts.hbs",
        },
        {
          type: "add",
          path: `${base}/transformers/{{camelCase name}}.Transform.ts`,
          templateFile: "plop-templates/feature/Transform.ts.hbs",
        },
        {
          type: "add",
          path: `${base}/services/__tests__/{{camelCase name}}.Service.test.ts`,
          templateFile: "plop-templates/feature/test.ts.hbs",
        },
        // Injection: register a starter OpenAPI path for the new slice so it
        // shows up at /docs the moment it's generated (fill in the real request/
        // response shapes once the slice's Validator/Transform are written).
        {
          type: "append",
          path: `${base}/docs/openapi.ts`,
          pattern: /\/\/ plop-openapi-anchor/,
          templateFile: "plop-templates/feature/openapi.ts.hbs",
        },
        // Injection: add the import for the mounted router (top of the file).
        {
          type: "append",
          path: `${base}/routes/index.ts`,
          pattern: /\/\/ plop-import-anchor/,
          template:
            'import {{camelCase name}}Routes from "./{{camelCase name}}.Route";',
        },
        // Injection: mount the new router at the anchor further down.
        {
          type: "append",
          path: `${base}/routes/index.ts`,
          pattern: /\/\/ plop-mount-anchor/,
          template:
            'router.use("/{{kebabCase (pluralize name)}}", {{camelCase name}}Routes);',
        },
        () =>
          "\n✅ Feature scaffolded. Add a Prisma model with `npm run gen model` (or `npx plop model`) then run `npm run migrate:dev`.",
      ];
    },
  });

  // ===========================================================================
  // route — a single Route-layer stub
  // ===========================================================================
  plop.setGenerator("route", {
    description: "Single Route layer stub (router + authenticate wiring)",
    prompts: [namePrompt],
    actions: [
      {
        type: "add",
        path: "src/routes/{{camelCase name}}.Route.ts",
        templateFile: "plop-templates/route.ts.hbs",
      },
    ],
  });

  // ===========================================================================
  // middleware — a single middleware stub
  // ===========================================================================
  plop.setGenerator("middleware", {
    description: "Single middleware stub",
    prompts: [namePrompt],
    actions: [
      {
        type: "add",
        path: "src/middlewares/{{camelCase name}}.ts",
        templateFile: "plop-templates/middleware.ts.hbs",
      },
    ],
  });

  // ===========================================================================
  // validator — a single Validator-layer stub
  // ===========================================================================
  plop.setGenerator("validator", {
    description: "Single Validator layer stub (zod schemas)",
    prompts: [namePrompt],
    actions: [
      {
        type: "add",
        path: "src/validators/{{camelCase name}}.Validator.ts",
        templateFile: "plop-templates/validator.ts.hbs",
      },
    ],
  });

  // ===========================================================================
  // model — append a Prisma model at the schema anchor
  // ===========================================================================
  plop.setGenerator("model", {
    description: "Append a Prisma model to prisma/schema.prisma (then migrate)",
    prompts: [namePrompt],
    actions: [
      {
        type: "append",
        path: "prisma/schema.prisma",
        pattern: /\/\/ plop-model-anchor/,
        templateFile: "plop-templates/model.hbs",
      },
      () =>
        "\n✅ Model appended to prisma/schema.prisma. Run `npm run migrate:dev` to create the migration and regenerate the Prisma client.",
    ],
  });
};
