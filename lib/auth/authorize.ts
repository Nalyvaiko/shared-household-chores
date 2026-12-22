import { randomBytes } from "node:crypto";

import { compare, hash } from "bcryptjs";

import { db } from "@/lib/db";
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
 * The Credentials provider's `authorize`: returns the user for a correct
 * email + password pair, and `null` (never a thrown error) otherwise.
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

  const user = await db.user.findUnique({
    where: { email: normalizeEmail(email) },
    select: { id: true, email: true, name: true, passwordHash: true },
  });
  if (!user) {
    await compare(password, await getDummyHash());
    return null;
  }

  const valid = await compare(password, user.passwordHash);
  if (!valid) return null;

  return { id: user.id, email: user.email, name: user.name };
}
