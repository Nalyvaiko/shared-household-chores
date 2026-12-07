import { beforeEach, describe, expect, it, vi } from "vitest";

const $queryRaw = vi.fn();
vi.mock("@/lib/db", () => ({ db: { $queryRaw } }));

const { GET } = await import("./route");

beforeEach(() => {
  $queryRaw.mockReset();
});

describe("GET /api/health", () => {
  it("answers 200 ok when the database responds", async () => {
    $queryRaw.mockResolvedValue([{ "?column?": 1 }]);

    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ok" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const [sql] = $queryRaw.mock.calls[0];
    expect(sql.join("")).toBe("SELECT 1");
  });

  it("answers 503 when the database doesn't, without the error's details", async () => {
    $queryRaw.mockRejectedValue(
      new Error("Can't reach database server at `db.internal:5432` as user `chores`"),
    );

    const response = await GET();

    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.text();
    expect(JSON.parse(body)).toEqual({ status: "unavailable" });
    expect(body).not.toContain("db.internal");
    expect(body).not.toContain("chores");
  });
});
