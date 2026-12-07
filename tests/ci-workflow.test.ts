import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(
  join(__dirname, "..", ".github", "workflows", "ci.yml"),
  "utf8",
);

// The `verify` job: from its key up to the `docker` job.
const verifyJob = workflow.slice(
  workflow.search(/^ {2}verify:/m),
  workflow.search(/^ {2}docker:/m),
);
// The `docker` job: from its key to the end of the file.
const dockerJob = workflow.slice(workflow.search(/^ {2}docker:/m));

const stepIndex = (run: string) => {
  const index = workflow.indexOf(run);
  expect(index, `step running "${run}"`).toBeGreaterThan(-1);
  return index;
};

describe("CI workflow", () => {
  it("pins the runner image instead of following ubuntu-latest", () => {
    expect(workflow).toContain("runs-on: ubuntu-24.04");
    expect(workflow).not.toContain("ubuntu-latest");
  });

  it("starts a Postgres 16 service with a health check", () => {
    expect(workflow).toMatch(/services:\s*\n\s*postgres:\s*\n\s*image: postgres:16/);
    expect(workflow).toContain("--health-cmd");
  });

  it("points DATABASE_URL and DIRECT_URL at the service", () => {
    expect(workflow).toMatch(/DATABASE_URL: postgresql:\/\/\S+@localhost:5432\//);
    expect(workflow).toMatch(/DIRECT_URL: postgresql:\/\/\S+@localhost:5432\//);
  });

  it("uses action majors that run on Node 24", () => {
    expect(workflow).toContain("actions/checkout@v7");
    expect(workflow).toContain("actions/setup-node@v7");
    expect(workflow).toContain("node-version: 24");
  });

  it("keeps the npm cache", () => {
    expect(workflow).toContain("cache: npm");
  });

  it("migrates and checks for drift after install and before typecheck", () => {
    const install = stepIndex("npm ci");
    const deploy = stepIndex("npx prisma migrate deploy");
    const diff = stepIndex("npx prisma migrate diff");
    const typecheck = stepIndex("npm run typecheck");
    expect(install).toBeLessThan(deploy);
    expect(deploy).toBeLessThan(diff);
    expect(diff).toBeLessThan(typecheck);
    expect(workflow).toContain("--to-schema-datamodel prisma/schema.prisma");
    expect(workflow).toContain("--exit-code");
  });

  it("still runs lint, typecheck, test and build", () => {
    for (const run of [
      "npm run lint",
      "npm run typecheck",
      "npm test",
      "npm run build",
    ]) {
      stepIndex(run);
    }
  });

  it("runs the integration tests against the service after the unit tests", () => {
    const deploy = stepIndex("npx prisma migrate deploy");
    const unit = workflow.search(/run: npm test\r?$/m);
    expect(unit, "the unit test step").toBeGreaterThan(-1);
    const integration = stepIndex("npm run test:integration");
    const build = stepIndex("npm run build");
    expect(deploy).toBeLessThan(unit);
    expect(unit).toBeLessThan(integration);
    expect(integration).toBeLessThan(build);
    expect(workflow).toContain("TEST_DATABASE_URL: ${{ env.DATABASE_URL }}");
  });

  it("restores the Next.js build cache before building", () => {
    const cache = stepIndex("path: .next/cache");
    const build = stepIndex("npm run build");
    expect(cache).toBeLessThan(build);
    // Keyed on the lockfile, so a dependency change never reuses a stale cache.
    expect(workflow).toContain("hashFiles('package-lock.json')");
  });

  it("runs the Chromium end-to-end tests after the build", () => {
    const build = stepIndex("npm run build");
    const install = stepIndex("npx playwright install --with-deps chromium");
    const e2e = stepIndex("npm run test:e2e");
    expect(build).toBeLessThan(install);
    expect(install).toBeLessThan(e2e);
    expect(workflow).toContain("npx playwright install-deps chromium");
    expect(workflow).toContain("path: ~/.cache/ms-playwright");
  });

  it("uploads the Playwright report only when the job fails", () => {
    const e2e = stepIndex("npm run test:e2e");
    const upload = stepIndex("actions/upload-artifact@v7");
    expect(e2e).toBeLessThan(upload);
    expect(workflow).toMatch(/if: failure\(\)\s*\n\s*uses: actions\/upload-artifact@v7/);
    expect(workflow).toContain("playwright-report/");
  });

  it("never runs the seed in the verify job", () => {
    expect(verifyJob.length).toBeGreaterThan(0);
    expect(verifyJob).not.toMatch(/seed/);
  });
});

describe("CI docker job", () => {
  const index = (text: string) => {
    const at = dockerJob.indexOf(text);
    expect(at, `docker job containing "${text}"`).toBeGreaterThan(-1);
    return at;
  };

  it("is a separate job on the pinned runner", () => {
    expect(workflow.search(/^ {2}docker:/m)).toBeGreaterThan(-1);
    expect(dockerJob).toMatch(/^ {2}docker:\r?\n {4}runs-on: ubuntu-24\.04/);
    index("actions/checkout@v7");
  });

  it("starts the whole stack with the single documented command", () => {
    index("run: docker compose up -d --build --wait");
  });

  it("checks /signin and the seeded demo household after startup", () => {
    const up = index("docker compose up -d --build --wait");
    const signin = index("http://localhost:3000/signin");
    const demo = index("id = 'demo-household'");
    expect(up).toBeLessThan(signin);
    expect(signin).toBeLessThan(demo);
    index('test "$status" = "200"');
    index("docker compose exec -T db psql");
  });

  it("prints the logs on failure and always removes the stack", () => {
    const logs = index("docker compose logs");
    const down = index("run: docker compose down -v");
    expect(logs).toBeLessThan(down);
    expect(dockerJob).toMatch(/if: failure\(\)\r?\n\s*run: \|[\s\S]*?docker compose logs/);
    expect(dockerJob).toMatch(/if: always\(\)\r?\n\s*run: docker compose down -v/);
  });
});
