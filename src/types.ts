/** Times are epoch milliseconds, as Clerk's APIs return them. */

export interface MockEmailAddress {
  id: string;
  emailAddress: string;
  verified: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface MockPhoneNumber {
  id: string;
  phoneNumber: string;
  verified: boolean;
  reservedForSecondFactor: boolean;
  defaultSecondFactor: boolean;
  /**
   * set by the Frontend API's prepare / attempt verification, so the
   * app can tell a code just checked from a number added through the Backend
   * API ("admin"). Absent on phones from older state files.
   */
  verificationStrategy?: string;
  verificationExpireAt?: number | null;
  verificationAttempts?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface MockUser {
  id: string;
  externalId: string | null;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  /** `salt:sha256(salt + password)`, or null when the user has no password. */
  passwordDigest: string | null;
  passwordCompromised: boolean;
  emailAddresses: MockEmailAddress[];
  phoneNumbers: MockPhoneNumber[];
  primaryEmailAddressId: string | null;
  primaryPhoneNumberId: string | null;
  publicMetadata: Record<string, unknown>;
  privateMetadata: Record<string, unknown>;
  unsafeMetadata: Record<string, unknown>;
  banned: boolean;
  locked: boolean;
  createdAt: number;
  updatedAt: number;
  lastSignInAt: number | null;
  lastActiveAt: number | null;
}

export type MockSessionStatus =
  | "active"
  | "ended"
  | "removed"
  | "revoked"
  | "expired";

export interface MockSession {
  id: string;
  clientId: string;
  userId: string;
  status: MockSessionStatus;
  createdAt: number;
  updatedAt: number;
  lastActiveAt: number;
  expireAt: number;
  abandonAt: number;
}

/** One browser, identified by its dev browser token (development instances). */
export interface MockClient {
  id: string;
  devBrowserToken: string;
  sessionIds: string[];
  lastActiveSessionId: string | null;
  signInId: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface MockSignInToken {
  id: string;
  userId: string;
  token: string;
  status: "pending" | "accepted" | "revoked";
  createdAt: number;
  updatedAt: number;
}

export interface MockSignIn {
  id: string;
  clientId: string;
  userId: string;
  identifier: string;
  status: "needs_first_factor" | "complete";
  firstFactorVerification: { status: string; strategy: string } | null;
  createdSessionId: string | null;
  createdAt: number;
}
