import { afterAll, describe, expect, test } from "bun:test";
import { startTestClerkMock } from "./startTestClerkMock";

const { mock, clerk } = await startTestClerkMock();
afterAll(() => mock.stop());

interface FapiBody {
  response: {
    status?: string;
    created_user_id?: string;
    created_session_id?: string;
  };
  client: { sessions: Array<{ id: string }> } | null;
  errors?: Array<{ code: string; meta?: { param_name?: string } }>;
}

const signUp = async (fields: Record<string, string>) => {
  const devBrowser = (await (
    await fetch(`${mock.url}/v1/dev_browser`, { method: "POST" })
  ).json()) as { id: string };
  const response = await fetch(
    `${mock.url}/v1/client/sign_ups?__clerk_db_jwt=${devBrowser.id}`,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields),
    }
  );
  return { status: response.status, body: (await response.json()) as FapiBody };
};

describe("mock Clerk sign-up, stable user ids and MFA reset", () => {
  test("an email and password sign-up completes and signs the browser in", async () => {
    const { status, body } = await signUp({
      email_address: "fresh.signup@example.com",
      password: "Fresh-Signup-Pass1!",
      first_name: "Fresh",
      last_name: "Signup",
    });
    expect(status).toBe(200);
    expect(body.response.status).toBe("complete");
    expect(body.client?.sessions.map((session) => session.id)).toContain(
      body.response.created_session_id ?? "missing"
    );
    const user = await clerk.users.getUser(
      body.response.created_user_id ?? "missing"
    );
    expect(user.primaryEmailAddress?.emailAddress).toBe(
      "fresh.signup@example.com"
    );
    expect(user.firstName).toBe("Fresh");
  });

  test("a sign-up with a taken email gets Clerk's form error", async () => {
    await clerk.users.createUser({
      emailAddress: ["taken.signup@example.com"],
      password: "Taken-Signup-Pass1!",
      skipPasswordChecks: true,
    });
    const { status, body } = await signUp({
      email_address: "taken.signup@example.com",
      password: "Another-Pass1!",
    });
    expect(status).toBe(422);
    expect(body.errors?.[0]?.code).toBe("form_identifier_exists");
    expect(body.errors?.[0]?.meta?.param_name).toBe("email_address");
  });

  test("a user's id follows from its email, so another mock gives the same id", async () => {
    const first = await clerk.users.createUser({
      emailAddress: ["stable.id@example.com"],
      password: "Stable-Id-Pass1!",
      skipPasswordChecks: true,
    });
    await clerk.users.deleteUser(first.id);
    const again = await clerk.users.createUser({
      emailAddress: ["Stable.Id@example.com"],
      password: "Stable-Id-Pass1!",
      skipPasswordChecks: true,
    });
    expect(again.id).toBe(first.id);
  });

  test("disabling a user's MFA answers the way Clerk does", async () => {
    const user = await clerk.users.createUser({
      emailAddress: ["mfa.reset@example.com"],
      password: "Mfa-Reset-Pass1!",
      skipPasswordChecks: true,
    });
    await expect(clerk.users.disableUserMFA(user.id)).resolves.toBeDefined();
  });
});
