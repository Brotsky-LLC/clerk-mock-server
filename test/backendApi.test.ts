import { afterAll, describe, expect, test } from "bun:test";
import { verifyToken } from "@clerk/backend";
import {
  createSigningKey,
  signJwt,
} from "../src/keys";
import { startTestClerkMock } from "./startTestClerkMock";

const { mock, clerk } = await startTestClerkMock();
afterAll(() => mock.stop());

describe("mock Clerk Backend API through @clerk/backend", () => {
  test("creates, finds, updates and deletes a user the way the E2E seed does", async () => {
    const created = await clerk.users.createUser({
      emailAddress: ["Seed.User@Example.com"],
      firstName: "Seed",
      lastName: "User",
      password: "correct horse battery",
      skipPasswordChecks: true,
    });
    expect(created.id).toStartWith("user_");
    expect(created.primaryEmailAddress?.emailAddress).toBe(
      "seed.user@example.com"
    );
    expect(created.passwordEnabled).toBe(true);

    const list = await clerk.users.getUserList({
      emailAddress: ["seed.user@example.com"],
      limit: 10,
    });
    expect(list.totalCount).toBe(1);
    expect(list.data[0]?.id).toBe(created.id);

    const emailId = created.emailAddresses[0]?.id ?? "";
    const email = await clerk.emailAddresses.updateEmailAddress(emailId, {
      verified: true,
      primary: true,
    });
    expect(email.verification?.status).toBe("verified");

    const updated = await clerk.users.updateUser(created.id, {
      firstName: "Renamed",
    });
    expect(updated.firstName).toBe("Renamed");

    await clerk.users.updateUserMetadata(created.id, {
      publicMetadata: { role: "member" },
    });
    expect((await clerk.users.getUser(created.id)).publicMetadata).toEqual({
      role: "member",
    });

    await clerk.users.deleteUser(created.id);
    await expect(clerk.users.getUser(created.id)).rejects.toMatchObject({
      status: 404,
    });
  });

  test("refuses a second user with the same email address", async () => {
    await clerk.users.createUser({ emailAddress: ["dupe@example.com"] });
    await expect(
      clerk.users.createUser({ emailAddress: ["dupe@example.com"] })
    ).rejects.toMatchObject({ status: 422 });
  });

  test("mints session tokens that @clerk/backend verifies against the mock's JWKS", async () => {
    const user = await clerk.users.createUser({
      emailAddress: ["token@example.com"],
    });
    const session = await clerk.sessions.createSession({ userId: user.id });
    const { jwt } = await clerk.sessions.getToken(session.id);

    const claims = await verifyToken(jwt, {
      secretKey: mock.config.secretKey,
      apiUrl: mock.url,
    });
    expect(claims.sub).toBe(user.id);
    expect(claims.sid).toBe(session.id);

    const sessions = await clerk.sessions.getSessionList({ userId: user.id });
    expect(sessions.data.map((s) => s.id)).toEqual([session.id]);

    const revoked = await clerk.sessions.revokeSession(session.id);
    expect(revoked.status).toBe("revoked");
  });

  test("rejects a token signed by another key", async () => {
    const user = await clerk.users.createUser({
      emailAddress: ["forged@example.com"],
    });
    const now = Math.floor(Date.now() / 1000);
    const forged = signJwt(createSigningKey(), {
      iss: `https://${mock.config.frontendApiHost}`,
      sub: user.id,
      sid: "sess_forged",
      iat: now,
      nbf: now,
      exp: now + 60,
    });
    await expect(
      verifyToken(forged, {
        secretKey: mock.config.secretKey,
        apiUrl: mock.url,
      })
    ).rejects.toThrow();
  });

  test("refuses Backend API calls without the secret key", async () => {
    const response = await Bun.fetch(`${mock.url}/v1/users`);
    expect(response.status).toBe(401);
  });

  test("issues testing tokens", async () => {
    const token = await clerk.testingTokens.createTestingToken();
    expect(token.token.length).toBeGreaterThan(10);
  });
});
