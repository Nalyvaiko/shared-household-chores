import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

// The transaction every chore mutation (complete, skip, claim, release, edit)
// runs in. A fake client: `$transaction` runs the callback with `tx`.
const tx = {
  $queryRaw: vi.fn(),
  membership: { findUnique: vi.fn() },
};
const $transaction = vi.fn(async (work: (client: typeof tx) => unknown) => work(tx));
vi.mock("@/lib/db", () => ({ db: { $transaction } }));

const { inHouseholdTransaction, isUniqueViolation } = await import("@/lib/chore/transaction");

const member = { id: "m_1", userId: "user_1", householdId: "household_1", role: "member" };

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError("boom", { code, clientVersion: "6.19.3" });
}

beforeEach(() => {
  tx.$queryRaw.mockReset();
  tx.membership.findUnique.mockReset();
  $transaction.mockClear();
});

describe("inHouseholdTransaction", () => {
  it("locks the household, re-reads the caller and hands their membership to the work", async () => {
    tx.membership.findUnique.mockResolvedValue(member);
    const work = vi.fn().mockResolvedValue({ kind: "done" });

    await expect(inHouseholdTransaction("household_1", "user_1", work)).resolves.toEqual({
      kind: "done",
    });

    // The Household row lock comes first: it is what member removal takes.
    const [sql, ...params] = tx.$queryRaw.mock.calls[0];
    expect(sql.join("?")).toMatch(/SELECT id FROM "Household" WHERE id = \? FOR UPDATE/);
    expect(params).toEqual(["household_1"]);
    expect(tx.membership.findUnique).toHaveBeenCalledWith({
      where: { userId_householdId: { userId: "user_1", householdId: "household_1" } },
    });
    expect(work).toHaveBeenCalledWith(tx, member);
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      tx.membership.findUnique.mock.invocationCallOrder[0],
    );
  });

  it("answers caller-gone without running the work when the caller was removed", async () => {
    tx.membership.findUnique.mockResolvedValue(null);
    const work = vi.fn();

    await expect(inHouseholdTransaction("household_1", "user_1", work)).resolves.toEqual({
      kind: "caller-gone",
    });
    expect(work).not.toHaveBeenCalled();
  });

  it("answers a unique violation with the action's own answer", async () => {
    tx.membership.findUnique.mockResolvedValue(member);
    const work = vi.fn().mockRejectedValue(prismaError("P2002"));

    await expect(
      inHouseholdTransaction("household_1", "user_1", work, { kind: "not-pending" }),
    ).resolves.toEqual({ kind: "not-pending" });
  });

  it("rethrows a unique violation when the action gives no answer for it", async () => {
    tx.membership.findUnique.mockResolvedValue(member);
    const error = prismaError("P2002");

    await expect(
      inHouseholdTransaction("household_1", "user_1", vi.fn().mockRejectedValue(error)),
    ).rejects.toBe(error);
  });

  it("rethrows every other error, even with an answer given", async () => {
    tx.membership.findUnique.mockResolvedValue(member);
    const notFound = prismaError("P2025");
    const plain = new Error("database down");

    await expect(
      inHouseholdTransaction("household_1", "user_1", vi.fn().mockRejectedValue(notFound), {
        kind: "not-pending",
      }),
    ).rejects.toBe(notFound);
    await expect(
      inHouseholdTransaction("household_1", "user_1", vi.fn().mockRejectedValue(plain), {
        kind: "not-pending",
      }),
    ).rejects.toBe(plain);
  });
});

describe("isUniqueViolation", () => {
  it("is true only for Prisma's P2002", () => {
    expect(isUniqueViolation(prismaError("P2002"))).toBe(true);
    expect(isUniqueViolation(prismaError("P2025"))).toBe(false);
    expect(isUniqueViolation(new Error("P2002"))).toBe(false);
    expect(isUniqueViolation({ code: "P2002" })).toBe(false);
  });
});
