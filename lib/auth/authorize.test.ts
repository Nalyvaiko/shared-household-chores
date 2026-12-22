import { compare, hashSync } from "bcryptjs";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BCRYPT_COST } from "@/lib/auth/validation";

const findUnique = vi.fn();
const signInThrottle = {
  findUnique: vi.fn(),
  upsert: vi.fn(),
  update: vi.fn(),
  deleteMany: vi.fn(),
};
vi.mock("@/lib/db", () => ({ db: { user: { findUnique }, signInThrottle } }));
// The real bcrypt, with `compare` wrapped so the tests can see each call.
vi.mock("bcryptjs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("bcryptjs")>();
  return { ...actual, compare: vi.fn(actual.compare) };
});
// The real "next-auth" entry imports "next/server", which does not resolve
// outside Next.js. Its error classes are re-exported from "@auth/core/errors".
vi.mock("next-auth", () => import("@auth/core/errors"));

const { authorizeCredentials, SignInRateLimited } = await import("./authorize");

// Low cost keeps the suite fast; `compare` reads the cost from the hash.
const storedUser = {
  id: "user_1",
  email: "alice@example.com",
  name: null,
  passwordHash: hashSync("correct horse", 4),
};

beforeEach(() => {
  findUnique.mockReset();
  vi.mocked(compare).mockClear();
  for (const fn of Object.values(signInThrottle)) fn.mockReset();
  // No throttle row: not locked; a first failure starts a fresh window.
  signInThrottle.findUnique.mockResolvedValue(null);
  signInThrottle.upsert.mockImplementation(async ({ create }) => ({
    ...create,
    lockedUntil: null,
  }));
});

describe("sign-in throttling", () => {
  it("refuses a locked-out email before checking the password, even a correct one", async () => {
    signInThrottle.findUnique.mockResolvedValue({
      key: "email:alice@example.com",
      failures: 10,
      windowStartedAt: new Date(),
      lockedUntil: new Date(Date.now() + 60_000),
    });
    findUnique.mockResolvedValue(storedUser);

    const attempt = authorizeCredentials({ email: "Alice@example.com", password: "correct horse" });
    await expect(attempt).rejects.toBeInstanceOf(SignInRateLimited);
    await expect(attempt).rejects.toMatchObject({ code: "rate_limited" });
    expect(findUnique).not.toHaveBeenCalled();
    expect(compare).not.toHaveBeenCalled();
  });

  it("counts a wrong password and an unknown email as failures, by normalised email", async () => {
    findUnique.mockResolvedValue(storedUser);
    await authorizeCredentials({ email: " ALICE@example.com", password: "wrong horse" });
    findUnique.mockResolvedValue(null);
    await authorizeCredentials({ email: "nobody@example.com", password: "x" });

    const keys = signInThrottle.upsert.mock.calls.map(([args]) => args.where.key);
    expect(keys).toEqual(["email:alice@example.com", "email:nobody@example.com"]);
    expect(signInThrottle.deleteMany).not.toHaveBeenCalled();
  });

  it("clears the count after a successful sign-in", async () => {
    findUnique.mockResolvedValue(storedUser);
    await authorizeCredentials({ email: "alice@example.com", password: "correct horse" });
    expect(signInThrottle.deleteMany).toHaveBeenCalledWith({
      where: { key: "email:alice@example.com" },
    });
    expect(signInThrottle.upsert).not.toHaveBeenCalled();
  });
});

describe("authorizeCredentials", () => {
  it("returns the user for the correct password", async () => {
    findUnique.mockResolvedValue(storedUser);

    const user = await authorizeCredentials({
      email: "alice@example.com",
      password: "correct horse",
    });

    expect(user).toEqual({ id: "user_1", email: "alice@example.com", name: null });
    expect(user).not.toHaveProperty("passwordHash");
  });

  it("normalises the submitted email before the lookup", async () => {
    findUnique.mockResolvedValue(storedUser);

    await authorizeCredentials({
      email: "  Alice@Example.COM ",
      password: "correct horse",
    });

    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { email: "alice@example.com" } }),
    );
  });

  it("returns null for a wrong password", async () => {
    findUnique.mockResolvedValue(storedUser);

    await expect(
      authorizeCredentials({ email: "alice@example.com", password: "wrong horse" }),
    ).resolves.toBeNull();
  });

  it("returns null for an unknown email", async () => {
    findUnique.mockResolvedValue(null);

    await expect(
      authorizeCredentials({ email: "nobody@example.com", password: "correct horse" }),
    ).resolves.toBeNull();
  });

  it("still runs one full-cost bcrypt comparison for an unknown email", async () => {
    // Otherwise a failed sign-in for an unregistered email returns at once,
    // while one for a real account waits for bcrypt - and the difference
    // tells anyone which emails have accounts.
    findUnique.mockResolvedValue(null);

    await expect(
      authorizeCredentials({ email: "nobody@example.com", password: "correct horse" }),
    ).resolves.toBeNull();

    expect(compare).toHaveBeenCalledTimes(1);
    const [password, againstHash] = vi.mocked(compare).mock.calls[0];
    expect(password).toBe("correct horse");
    // The same cost as stored passwords, so it takes as long as a real check.
    expect(againstHash).toMatch(new RegExp(`^\\$2[aby]\\$${BCRYPT_COST}\\$`));
  });

  it("runs exactly one bcrypt comparison for a known email too", async () => {
    findUnique.mockResolvedValue(storedUser);
    await authorizeCredentials({ email: "alice@example.com", password: "wrong horse" });
    expect(compare).toHaveBeenCalledTimes(1);
  });

  it("returns null for missing or non-string credentials without querying", async () => {
    await expect(authorizeCredentials(undefined)).resolves.toBeNull();
    await expect(authorizeCredentials({ email: "a@example.com" })).resolves.toBeNull();
    await expect(
      authorizeCredentials({ email: 1, password: "correct horse" }),
    ).resolves.toBeNull();
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("returns null for a password over 72 bytes, even when its first 72 bytes match", async () => {
    const password72 = "p".repeat(72);
    findUnique.mockResolvedValue({ ...storedUser, passwordHash: hashSync(password72, 4) });

    // bcrypt alone would accept this: it ignores everything after byte 72.
    await expect(
      authorizeCredentials({ email: "alice@example.com", password: password72 }),
    ).resolves.toEqual({ id: "user_1", email: "alice@example.com", name: null });
    findUnique.mockClear();

    await expect(
      authorizeCredentials({ email: "alice@example.com", password: `${password72}extra` }),
    ).resolves.toBeNull();
    // 36 x "é" is 72 bytes; one more character pushes it over.
    await expect(
      authorizeCredentials({ email: "alice@example.com", password: "é".repeat(37) }),
    ).resolves.toBeNull();
    expect(findUnique).not.toHaveBeenCalled();
  });
});
