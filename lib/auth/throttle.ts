import type { Prisma } from "@prisma/client";

// Throttling password guessing: after MAX_FAILURES failed sign-ins for one
// email within WINDOW_MS, that email is locked for LOCK_MS - every attempt,
// even with the right password, is refused until then. Stored in Postgres
// (`SignInThrottle`), not memory: on Vercel each request may run on a
// different instance. Keyed by the normalised email whether or not an
// account exists, so a lockout reveals nothing about registration.

/** Plenty for mistyping your own password, far too few for guessing it. */
export const MAX_FAILURES = 10;
export const WINDOW_MS = 15 * 60 * 1000;
export const LOCK_MS = 15 * 60 * 1000;

type Client = Pick<Prisma.TransactionClient, "signInThrottle">;

/** The throttle key for a normalised email. */
export function emailKey(normalizedEmail: string): string {
  return `email:${normalizedEmail}`;
}

/** Whether `key` is locked out at `now`. */
export async function isLockedOut(client: Client, key: string, now: Date): Promise<boolean> {
  const row = await client.signInThrottle.findUnique({ where: { key } });
  return row?.lockedUntil != null && row.lockedUntil.getTime() > now.getTime();
}

/**
 * Counts one failed attempt. The increment is a single atomic upsert, so
 * concurrent failures are all counted. A window that has run out starts
 * over at 1; reaching MAX_FAILURES within the window sets the lock.
 */
export async function recordFailure(client: Client, key: string, now: Date): Promise<void> {
  const row = await client.signInThrottle.upsert({
    where: { key },
    create: { key, failures: 1, windowStartedAt: now },
    update: { failures: { increment: 1 } },
  });

  const windowOver = now.getTime() - row.windowStartedAt.getTime() >= WINDOW_MS;
  const lockOver = row.lockedUntil !== null && row.lockedUntil.getTime() <= now.getTime();
  if (windowOver || lockOver) {
    await client.signInThrottle.update({
      where: { key },
      data: { failures: 1, windowStartedAt: now, lockedUntil: null },
    });
    return;
  }
  if (row.failures >= MAX_FAILURES && row.lockedUntil === null) {
    await client.signInThrottle.update({
      where: { key },
      data: { lockedUntil: new Date(now.getTime() + LOCK_MS) },
    });
  }
}

/** Forgets the failures for `key` after a successful sign-in. */
export async function clearFailures(client: Client, key: string): Promise<void> {
  await client.signInThrottle.deleteMany({ where: { key } });
}
