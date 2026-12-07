import { randomBytes } from "node:crypto";

import { compare, hash } from "bcryptjs";
import { CredentialsSignin } from "next-auth";

import { db } from "@/lib/db";
import { clearFailures, emailKey, isLockedOut, recordFailure } from "@/lib/auth/throttle";
import {
  BCRYPT_COST,
  normalizeEmail,
  PASSWORD_MAX_BYTES,
  utf8ByteLength,
} from "@/lib/auth/validation";

/**
 * A real bcrypt hash, at the same cost as stored passwords, of a random
 * password nobody knows. An unknown email is compared against it, so a failed
 * sign-in takes the same bcrypt time whether or not the account exists, and
 * response time doesn't reveal which emails are registered. Made once, on
 * first use, so importing this module stays cheap.
 */
let dummyHash: Promise<string> | undefined;
function getDummyHash(): Promise<string> {
  dummyHash ??= hash(randomBytes(16).toString("hex"), BCRYPT_COST);
  return dummyHash;
}

export type AuthorizedUser = {
  id: string;
  email: string;
  name: string | null;
};

/**
 * Thrown while an email is locked out (lib/auth/throttle.ts). Auth.js turns
 * it into a CredentialsSignin error carrying this `code`, which the sign-in
 * action shows as its own message. The code goes into a URL, so it says only
 * "rate limited", never anything about the account.
 */
export class SignInRateLimited extends CredentialsSignin {
  override code = "rate_limited";
}

/**
 * The Credentials provider's `authorize`: returns the user for a correct
 * email + password pair, and `null` otherwise - or throws
 * `SignInRateLimited` while the email is locked out after too many failures.
 */
export async function authorizeCredentials(
  credentials: Partial<Record<string, unknown>> | undefined,
): Promise<AuthorizedUser | null> {
  const email = credentials?.email;
  const password = credentials?.password;
  if (typeof email !== "string" || typeof password !== "string") return null;
  if (email.length === 0 || password.length === 0) return null;
  // bcrypt compares only the first 72 bytes, so a longer password would match
  // the stored hash of its own 72-byte prefix. Reject it before comparing.
  if (utf8ByteLength(password) > PASSWORD_MAX_BYTES) return null;

  const normalized = normalizeEmail(email);
  const key = emailKey(normalized);
  const now = new Date();
  // Checked before the password, so a correct guess during a lockout is
  // refused too - otherwise guessing could carry on regardless.
  if (await isLockedOut(db, key, now)) throw new SignInRateLimited();

  const user = await db.user.findUnique({
    where: { email: normalized },
    select: { id: true, email: true, name: true, passwordHash: true },
  });
  if (!user) {
    await compare(password, await getDummyHash());
    await recordFailure(db, key, now);
    return null;
  }

  const valid = await compare(password, user.passwordHash);
  if (!valid) {
    await recordFailure(db, key, now);
    return null;
  }

  await clearFailures(db, key);
  return { id: user.id, email: user.email, name: user.name };
}
