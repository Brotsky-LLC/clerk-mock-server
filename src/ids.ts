import { createHash, randomBytes } from "node:crypto";

const ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** A Clerk-shaped id such as `user_2abc…`: the prefix plus 27 base62 characters. */
export const newClerkId = (prefix: string): string => {
  const bytes = randomBytes(27);
  let body = "";
  for (const byte of bytes) body += ALPHABET[byte % ALPHABET.length];
  return `${prefix}_${body}`;
};

/**
 * The same Clerk-shaped id for the same `seed` on every mock instance
 *. E2E runs seed the database on one runner and run the specs
 * against a fresh mock on another, so a user's id must follow from its email
 * for the stored `clerkId` to match.
 */
export const stableClerkId = (prefix: string, seed: string): string => {
  const bytes = createHash("sha256").update(seed).digest();
  let body = "";
  for (const byte of bytes.subarray(0, 27)) {
    body += ALPHABET[byte % ALPHABET.length];
  }
  return `${prefix}_${body}`;
};

/** `salt:sha256(salt + password)`. A mock only needs to tell passwords apart. */
export const digestPassword = (password: string): string => {
  const salt = randomBytes(8).toString("hex");
  const hash = createHash("sha256").update(`${salt}${password}`).digest("hex");
  return `${salt}:${hash}`;
};

export const passwordMatches = (
  digest: string | null,
  password: string
): boolean => {
  if (!digest) return false;
  const [salt, hash] = digest.split(":");
  return (
    createHash("sha256").update(`${salt}${password}`).digest("hex") === hash
  );
};
