import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { newClerkId } from "./ids";
import type {
  MockClient,
  MockSession,
  MockSignIn,
  MockSignInToken,
  MockUser,
} from "./types";

/** How long a session lives before it expires, matching Clerk's 7-day default. */
const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Everything the mock knows. Users are written to `stateFile` (when set) so a
 * restarted mock still signs in the users the E2E seed created; sessions,
 * browsers and sign-ins are per run, as a restart signs every browser out.
 */
export class ClerkMockState {
  readonly users = new Map<string, MockUser>();
  readonly sessions = new Map<string, MockSession>();
  readonly clients = new Map<string, MockClient>();
  readonly signIns = new Map<string, MockSignIn>();
  /** Handshake nonce → the cookie directives the app's middleware sets. */
  readonly handshakeNonces = new Map<string, string[]>();
  /** Sign-in token (the `ticket`) → the user it signs in, until used or revoked. */
  readonly signInTokens = new Map<string, MockSignInToken>();

  constructor(private readonly stateFile: string | null) {
    if (stateFile && existsSync(stateFile)) {
      const saved = JSON.parse(readFileSync(stateFile, "utf8")) as {
        users?: MockUser[];
      };
      for (const user of saved.users ?? []) this.users.set(user.id, user);
    }
  }

  /** Writes users to the state file; a no-op without one. */
  persist(): void {
    if (!this.stateFile) return;
    writeFileSync(
      this.stateFile,
      JSON.stringify({ users: [...this.users.values()] }, null, 2)
    );
  }

  findUserByEmail(emailAddress: string): MockUser | undefined {
    const wanted = emailAddress.trim().toLowerCase();
    for (const user of this.users.values()) {
      if (user.emailAddresses.some((e) => e.emailAddress === wanted))
        return user;
    }
    return undefined;
  }

  findUserByEmailAddressId(emailAddressId: string): MockUser | undefined {
    for (const user of this.users.values()) {
      if (user.emailAddresses.some((e) => e.id === emailAddressId)) return user;
    }
    return undefined;
  }

  findUserByPhoneNumberId(phoneNumberId: string): MockUser | undefined {
    for (const user of this.users.values()) {
      if (user.phoneNumbers.some((p) => p.id === phoneNumberId)) return user;
    }
    return undefined;
  }

  findUserByPhoneNumber(phoneNumber: string): MockUser | undefined {
    for (const user of this.users.values()) {
      if (user.phoneNumbers.some((p) => p.phoneNumber === phoneNumber))
        return user;
    }
    return undefined;
  }

  /** The browser a dev browser token names, created on first sight. */
  clientForDevBrowser(devBrowserToken: string): MockClient {
    for (const client of this.clients.values()) {
      if (client.devBrowserToken === devBrowserToken) return client;
    }
    const now = Date.now();
    const client: MockClient = {
      id: newClerkId("client"),
      devBrowserToken,
      sessionIds: [],
      lastActiveSessionId: null,
      signInId: null,
      createdAt: now,
      updatedAt: now,
    };
    this.clients.set(client.id, client);
    return client;
  }

  /** Starts an active session for `userId` on `clientId` (the BAPI path has no browser). */
  createSession(userId: string, clientId: string): MockSession {
    const now = Date.now();
    const session: MockSession = {
      id: newClerkId("sess"),
      clientId,
      userId,
      status: "active",
      createdAt: now,
      updatedAt: now,
      lastActiveAt: now,
      expireAt: now + SESSION_LIFETIME_MS,
      abandonAt: now + SESSION_LIFETIME_MS,
    };
    this.sessions.set(session.id, session);
    const client = this.clients.get(clientId);
    if (client) {
      client.sessionIds.push(session.id);
      client.lastActiveSessionId = session.id;
      client.updatedAt = now;
    }
    const user = this.users.get(userId);
    if (user) {
      user.lastSignInAt = now;
      user.lastActiveAt = now;
    }
    return session;
  }

  /** Active sessions on a browser, newest last. */
  activeSessionsFor(client: MockClient): MockSession[] {
    return client.sessionIds
      .map((id) => this.sessions.get(id))
      .filter(
        (session): session is MockSession =>
          session?.status === "active" && this.users.has(session.userId)
      );
  }

  /** Ends a session with `status`, leaving it readable through the Backend API. */
  endSession(sessionId: string, status: MockSession["status"]): void {
    const session = this.sessions.get(sessionId);
    if (!session || session.status !== "active") return;
    session.status = status;
    session.updatedAt = Date.now();
    const client = this.clients.get(session.clientId);
    if (client?.lastActiveSessionId === sessionId) {
      client.lastActiveSessionId =
        this.activeSessionsFor(client).at(-1)?.id ?? null;
    }
  }

  /** Deletes a user and revokes their sessions, as Clerk does. */
  deleteUser(userId: string): boolean {
    if (!this.users.delete(userId)) return false;
    for (const session of this.sessions.values()) {
      if (session.userId === userId) this.endSession(session.id, "revoked");
    }
    this.persist();
    return true;
  }
}
