import type { MockEmailAddress, MockPhoneNumber, MockUser } from "../types";

const verification = (verified: boolean, strategy: string) => ({
  object: "verification",
  status: verified ? "verified" : "unverified",
  strategy,
  attempts: null,
  expire_at: null,
});

export const serializeEmailAddress = (email: MockEmailAddress) => ({
  object: "email_address",
  id: email.id,
  email_address: email.emailAddress,
  reserved: false,
  verification: verification(email.verified, "admin"),
  linked_to: [],
  matches_sso_connection: false,
  created_at: email.createdAt,
  updated_at: email.updatedAt,
});

export const serializePhoneNumber = (phone: MockPhoneNumber) => ({
  object: "phone_number",
  id: phone.id,
  phone_number: phone.phoneNumber,
  reserved_for_second_factor: phone.reservedForSecondFactor,
  default_second_factor: phone.defaultSecondFactor,
  reserved: false,
  verification: {
    ...verification(phone.verified, phone.verificationStrategy ?? "admin"),
    attempts: phone.verificationAttempts ?? null,
    expire_at: phone.verificationExpireAt ?? null,
  },
  linked_to: [],
  backup_codes: null,
  created_at: phone.createdAt,
  updated_at: phone.updatedAt,
});

/**
 * A self-contained avatar image. The real instance hands out an
 * `img.clerk.com` preview, which the browser cannot fetch in CI; clerk-js then
 * falls back to initials drawn in a colour that fails dark-mode contrast, and
 * the app's accessibility gates fail on Clerk's markup, not the app's. clerk-js
 * leaves a non-Clerk URL as it is, so a data URI always renders.
 */
export const AVATAR_IMAGE_URL = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1" fill="#3078C0"/></svg>'
)}`;

/**
 * A user as both APIs return it. The Backend API adds `private_metadata`,
 * `banned` and `locked`; the Frontend API never shows those to the browser.
 */
export const serializeUser = (
  user: MockUser,
  audience: "backend" | "frontend"
) => ({
  object: "user",
  id: user.id,
  external_id: user.externalId,
  username: user.username,
  first_name: user.firstName,
  last_name: user.lastName,
  image_url: AVATAR_IMAGE_URL,
  profile_image_url: AVATAR_IMAGE_URL,
  has_image: false,
  primary_email_address_id: user.primaryEmailAddressId,
  primary_phone_number_id: user.primaryPhoneNumberId,
  primary_web3_wallet_id: null,
  email_addresses: user.emailAddresses.map(serializeEmailAddress),
  phone_numbers: user.phoneNumbers.map(serializePhoneNumber),
  web3_wallets: [],
  external_accounts: [],
  enterprise_accounts: [],
  saml_accounts: [],
  passkeys: [],
  password_enabled: user.passwordDigest !== null,
  totp_enabled: false,
  backup_code_enabled: false,
  two_factor_enabled: false,
  public_metadata: user.publicMetadata,
  unsafe_metadata: user.unsafeMetadata,
  last_sign_in_at: user.lastSignInAt,
  last_active_at: user.lastActiveAt,
  create_organization_enabled: false,
  create_organizations_limit: null,
  delete_self_enabled: false,
  legal_accepted_at: null,
  locale: null,
  created_at: user.createdAt,
  updated_at: user.updatedAt,
  ...(audience === "backend"
    ? {
        private_metadata: user.privateMetadata,
        banned: user.banned,
        locked: user.locked,
        lockout_expires_in_seconds: null,
        verification_attempts_remaining: user.locked ? 0 : 100,
      }
    : { organization_memberships: [] }),
});
