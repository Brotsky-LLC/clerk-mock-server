import { digestPassword, newClerkId, stableClerkId } from "./ids";
import type { ClerkMockState } from "./state";
import type { MockEmailAddress, MockPhoneNumber, MockUser } from "./types";

const asStrings = (value: unknown): string[] => {
  if (Array.isArray(value))
    return value.filter((v): v is string => typeof v === "string");
  return typeof value === "string" && value ? [value] : [];
};

const asRecord = (value: unknown): Record<string, unknown> | undefined => {
  if (typeof value === "string") {
    try {
      return asRecord(JSON.parse(value));
    } catch {
      return undefined;
    }
  }
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
};

const optionalString = (value: unknown): string | null | undefined =>
  value === null ? null : typeof value === "string" ? value : undefined;

export const newEmailAddress = (
  emailAddress: string,
  verified: boolean
): MockEmailAddress => {
  const now = Date.now();
  return {
    id: newClerkId("idn"),
    emailAddress: emailAddress.trim().toLowerCase(),
    verified,
    createdAt: now,
    updatedAt: now,
  };
};

export const newPhoneNumber = (
  phoneNumber: string,
  verified: boolean
): MockPhoneNumber => {
  const now = Date.now();
  return {
    id: newClerkId("idn"),
    phoneNumber,
    verified,
    reservedForSecondFactor: false,
    defaultSecondFactor: false,
    createdAt: now,
    updatedAt: now,
  };
};

export type UserWriteResult =
  | { ok: true; user: MockUser }
  | { ok: false; code: string; message: string };

/**
 * `POST /v1/users`. Addresses added through the Backend API are verified, as
 * in Clerk. Duplicate email addresses are refused with Clerk's error code.
 */
export const createUser = (
  state: ClerkMockState,
  body: Record<string, unknown>
): UserWriteResult => {
  const emails = asStrings(body.email_address);
  for (const email of emails) {
    if (state.findUserByEmail(email)) {
      return {
        ok: false,
        code: "form_identifier_exists",
        message: "That email address is taken. Please try another.",
      };
    }
  }
  const now = Date.now();
  const emailAddresses = emails.map((email) => newEmailAddress(email, true));
  const phoneNumbers = asStrings(body.phone_number).map((phone) =>
    newPhoneNumber(phone, true)
  );
  const password = optionalString(body.password);
  // Stable per first email, unless an earlier user already holds that id
  // (its address changed since) — then a fresh one.
  const stableId = emails[0]
    ? stableClerkId("user", emails[0].trim().toLowerCase())
    : null;
  const user: MockUser = {
    id: stableId && !state.users.has(stableId) ? stableId : newClerkId("user"),
    externalId: optionalString(body.external_id) ?? null,
    username: optionalString(body.username) ?? null,
    firstName: optionalString(body.first_name) ?? null,
    lastName: optionalString(body.last_name) ?? null,
    passwordDigest: password ? digestPassword(password) : null,
    passwordCompromised: false,
    emailAddresses,
    phoneNumbers,
    primaryEmailAddressId: emailAddresses[0]?.id ?? null,
    primaryPhoneNumberId: phoneNumbers[0]?.id ?? null,
    publicMetadata: asRecord(body.public_metadata) ?? {},
    privateMetadata: asRecord(body.private_metadata) ?? {},
    unsafeMetadata: asRecord(body.unsafe_metadata) ?? {},
    banned: false,
    locked: false,
    createdAt: now,
    updatedAt: now,
    lastSignInAt: null,
    lastActiveAt: null,
  };
  state.users.set(user.id, user);
  state.persist();
  return { ok: true, user };
};

/** `PATCH /v1/users/:id`: only the fields present in the body change. */
export const updateUser = (
  state: ClerkMockState,
  user: MockUser,
  body: Record<string, unknown>
): MockUser => {
  const password = optionalString(body.password);
  if (password) {
    user.passwordDigest = digestPassword(password);
    user.passwordCompromised = false;
  }
  for (const [field, key] of [
    ["firstName", "first_name"],
    ["lastName", "last_name"],
    ["username", "username"],
    ["externalId", "external_id"],
    ["primaryEmailAddressId", "primary_email_address_id"],
    ["primaryPhoneNumberId", "primary_phone_number_id"],
  ] as const) {
    const value = optionalString(body[key]);
    if (value !== undefined) user[field] = value;
  }
  for (const [field, key] of [
    ["publicMetadata", "public_metadata"],
    ["privateMetadata", "private_metadata"],
    ["unsafeMetadata", "unsafe_metadata"],
  ] as const) {
    const value = asRecord(body[key]);
    if (value) user[field] = value;
  }
  user.updatedAt = Date.now();
  state.persist();
  return user;
};

/** `PATCH /v1/users/:id/metadata`: a shallow merge, where `null` deletes a key. */
export const mergeUserMetadata = (
  state: ClerkMockState,
  user: MockUser,
  body: Record<string, unknown>
): MockUser => {
  for (const [field, key] of [
    ["publicMetadata", "public_metadata"],
    ["privateMetadata", "private_metadata"],
    ["unsafeMetadata", "unsafe_metadata"],
  ] as const) {
    const patch = asRecord(body[key]);
    if (!patch) continue;
    const merged = { ...user[field], ...patch };
    for (const [k, v] of Object.entries(patch))
      if (v === null) delete merged[k];
    user[field] = merged;
  }
  user.updatedAt = Date.now();
  state.persist();
  return user;
};
