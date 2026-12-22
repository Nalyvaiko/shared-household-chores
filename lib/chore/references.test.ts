import type { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { categoryBelongs, hasMalformedReference, nonMemberIds } from "@/lib/chore/references";

// The checks the create and edit chore actions use to keep a chore's category
// and assignees inside the caller's household. The posted ids come from the
// client, so another household's id must be refused exactly like an unknown
// one, and an id that cannot be real must never reach the database.

const client = {
  category: { findUnique: vi.fn() },
  membership: { findMany: vi.fn() },
};
const tx = client as unknown as Prisma.TransactionClient;

beforeEach(() => {
  client.category.findUnique.mockReset();
  client.membership.findMany.mockReset();
});

describe("categoryBelongs", () => {
  it("accepts a category of this household", async () => {
    client.category.findUnique.mockResolvedValue({ id: "cat_1", householdId: "household_1" });
    await expect(categoryBelongs(tx, "cat_1", "household_1")).resolves.toBe(true);
    expect(client.category.findUnique).toHaveBeenCalledWith({ where: { id: "cat_1" } });
  });

  it("refuses another household's category like an unknown one", async () => {
    client.category.findUnique.mockResolvedValue({ id: "cat_9", householdId: "household_2" });
    await expect(categoryBelongs(tx, "cat_9", "household_1")).resolves.toBe(false);

    client.category.findUnique.mockResolvedValue(null);
    await expect(categoryBelongs(tx, "cat_404", "household_1")).resolves.toBe(false);
  });

  it.each(["", "   ", "bad\u0000id", "x".repeat(201)])(
    "refuses %j without querying",
    async (categoryId) => {
      await expect(categoryBelongs(tx, categoryId, "household_1")).resolves.toBe(false);
      expect(client.category.findUnique).not.toHaveBeenCalled();
    },
  );
});

describe("nonMemberIds", () => {
  it("returns nothing when every id is a current member", async () => {
    client.membership.findMany.mockResolvedValue([{ userId: "u1" }, { userId: "u2" }]);
    await expect(nonMemberIds(tx, ["u1", "u2"], "household_1")).resolves.toEqual([]);
    expect(client.membership.findMany).toHaveBeenCalledWith({
      where: { householdId: "household_1", userId: { in: ["u1", "u2"] } },
      select: { userId: true },
    });
  });

  it("returns the ids that are not members here, in the order given", async () => {
    // u3 is another household's user (or removed): no membership row here.
    client.membership.findMany.mockResolvedValue([{ userId: "u1" }]);
    await expect(nonMemberIds(tx, ["u3", "u1", "u4"], "household_1")).resolves.toEqual([
      "u3",
      "u4",
    ]);
  });

  it("counts malformed ids as non-members without querying them", async () => {
    client.membership.findMany.mockResolvedValue([{ userId: "u1" }]);
    await expect(nonMemberIds(tx, ["u1", "", "bad\u0000"], "household_1")).resolves.toEqual([
      "",
      "bad\u0000",
    ]);
    expect(client.membership.findMany.mock.calls[0][0].where.userId.in).toEqual(["u1"]);
  });

  it("does not query at all when no id is plausible", async () => {
    await expect(nonMemberIds(tx, [""], "household_1")).resolves.toEqual([""]);
    await expect(nonMemberIds(tx, [], "household_1")).resolves.toEqual([]);
    expect(client.membership.findMany).not.toHaveBeenCalled();
  });
});

describe("hasMalformedReference", () => {
  it("allows no category and well-formed ids", () => {
    expect(hasMalformedReference("", [])).toBe(false);
    expect(hasMalformedReference("cat_1", ["u1", "u2"])).toBe(false);
  });

  it("flags a category or a member id that cannot be an id", () => {
    expect(hasMalformedReference("   ", [])).toBe(true);
    expect(hasMalformedReference("cat\u0000", [])).toBe(true);
    expect(hasMalformedReference("", ["u1", ""])).toBe(true);
    expect(hasMalformedReference("", ["x".repeat(201)])).toBe(true);
  });
});
