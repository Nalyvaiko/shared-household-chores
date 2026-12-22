import type { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearFailures,
  emailKey,
  isLockedOut,
  LOCK_MS,
  MAX_FAILURES,
  recordFailure,
  WINDOW_MS,
} from "@/lib/auth/throttle";

const signInThrottle = {
  findUnique: vi.fn(),
  upsert: vi.fn(),
  update: vi.fn(),
  deleteMany: vi.fn(),
};
const client = { signInThrottle } as unknown as Pick<Prisma.TransactionClient, "signInThrottle">;

const KEY = emailKey("alice@example.com");
const NOW = new Date("2026-12-06T12:00:00.000Z");
const at = (ms: number) => new Date(NOW.getTime() + ms);

beforeEach(() => {
  for (const fn of Object.values(signInThrottle)) fn.mockReset();
});

describe("isLockedOut", () => {
  it("is false with no row, no lock, or an expired lock", async () => {
    signInThrottle.findUnique.mockResolvedValue(null);
    await expect(isLockedOut(client, KEY, NOW)).resolves.toBe(false);
    signInThrottle.findUnique.mockResolvedValue({ failures: 3, lockedUntil: null });
    await expect(isLockedOut(client, KEY, NOW)).resolves.toBe(false);
    signInThrottle.findUnique.mockResolvedValue({ failures: 10, lockedUntil: NOW });
    await expect(isLockedOut(client, KEY, NOW)).resolves.toBe(false);
  });

  it("is true while the lock lasts", async () => {
    signInThrottle.findUnique.mockResolvedValue({ failures: 10, lockedUntil: at(1) });
    await expect(isLockedOut(client, KEY, NOW)).resolves.toBe(true);
  });
});

describe("recordFailure", () => {
  it("starts a window on the first failure, with one atomic upsert", async () => {
    signInThrottle.upsert.mockResolvedValue({ failures: 1, windowStartedAt: NOW, lockedUntil: null });
    await recordFailure(client, KEY, NOW);
    expect(signInThrottle.upsert).toHaveBeenCalledWith({
      where: { key: KEY },
      create: { key: KEY, failures: 1, windowStartedAt: NOW },
      update: { failures: { increment: 1 } },
    });
    expect(signInThrottle.update).not.toHaveBeenCalled();
  });

  it("locks the key for LOCK_MS on reaching MAX_FAILURES within the window", async () => {
    signInThrottle.upsert.mockResolvedValue({
      failures: MAX_FAILURES,
      windowStartedAt: at(-60_000),
      lockedUntil: null,
    });
    await recordFailure(client, KEY, NOW);
    expect(signInThrottle.update).toHaveBeenCalledWith({
      where: { key: KEY },
      data: { lockedUntil: at(LOCK_MS) },
    });
  });

  it("does not lock below MAX_FAILURES", async () => {
    signInThrottle.upsert.mockResolvedValue({
      failures: MAX_FAILURES - 1,
      windowStartedAt: at(-60_000),
      lockedUntil: null,
    });
    await recordFailure(client, KEY, NOW);
    expect(signInThrottle.update).not.toHaveBeenCalled();
  });

  it("starts over at 1 once the window has run out", async () => {
    signInThrottle.upsert.mockResolvedValue({
      failures: MAX_FAILURES,
      windowStartedAt: at(-WINDOW_MS),
      lockedUntil: null,
    });
    await recordFailure(client, KEY, NOW);
    expect(signInThrottle.update).toHaveBeenCalledWith({
      where: { key: KEY },
      data: { failures: 1, windowStartedAt: NOW, lockedUntil: null },
    });
  });

  it("starts over at 1 once an earlier lock has expired", async () => {
    signInThrottle.upsert.mockResolvedValue({
      failures: MAX_FAILURES + 1,
      windowStartedAt: at(-60_000),
      lockedUntil: at(-1),
    });
    await recordFailure(client, KEY, NOW);
    expect(signInThrottle.update).toHaveBeenCalledWith({
      where: { key: KEY },
      data: { failures: 1, windowStartedAt: NOW, lockedUntil: null },
    });
  });
});

describe("clearFailures", () => {
  it("removes the row (and is fine when there is none)", async () => {
    signInThrottle.deleteMany.mockResolvedValue({ count: 0 });
    await clearFailures(client, KEY);
    expect(signInThrottle.deleteMany).toHaveBeenCalledWith({ where: { key: KEY } });
  });
});

describe("emailKey", () => {
  it("prefixes the normalised email", () => {
    expect(emailKey("alice@example.com")).toBe("email:alice@example.com");
  });
});
