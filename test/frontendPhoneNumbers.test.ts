import { afterAll, describe, expect, test } from "bun:test";
import { startTestClerkMock } from "./startTestClerkMock";

const { mock, clerk } = await startTestClerkMock();
afterAll(() => mock.stop());

interface PhoneJson {
  id: string;
  phone_number: string;
  verification: {
    status: string;
    strategy: string;
    expire_at: number | null;
  } | null;
}

interface FapiBody<T> {
  response: T;
  errors?: Array<{ code: string }>;
}

/** Signs a fresh browser up, so it has an active session. */
const signedInBrowser = async (email: string) => {
  const devBrowser = (await (
    await fetch(`${mock.url}/v1/dev_browser`, { method: "POST" })
  ).json()) as { id: string };
  const signUp = (await (
    await fetch(
      `${mock.url}/v1/client/sign_ups?__clerk_db_jwt=${devBrowser.id}`,
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          email_address: email,
          password: "Phone-Pass1!",
        }),
      }
    )
  ).json()) as FapiBody<{
    created_user_id: string;
    created_session_id: string;
  }>;
  const call = async <T>(
    path: string,
    fields: Record<string, string> = {},
    method = "POST"
  ) => {
    const query = new URLSearchParams({
      __clerk_db_jwt: devBrowser.id,
      _clerk_session_id: signUp.response.created_session_id,
      ...(method === "POST" || method === "GET" ? {} : { _method: method }),
    });
    const response = await fetch(`${mock.url}${path}?${query}`, {
      method: method === "GET" ? "GET" : "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: method === "GET" ? undefined : new URLSearchParams(fields),
    });
    return {
      status: response.status,
      body: (await response.json()) as FapiBody<T>,
    };
  };
  return { userId: signUp.response.created_user_id, call };
};

describe("mock Clerk lets the signed-in user add and verify a phone", () => {
  test("add, ask for a code and enter 424242 verifies the phone with a fresh phone_code check", async () => {
    const browser = await signedInBrowser("phone.adder@example.com");
    const created = await browser.call<PhoneJson>("/v1/me/phone_numbers", {
      phone_number: "+12125550123",
    });
    expect(created.status).toBe(200);
    expect(created.body.response.verification?.status).toBe("unverified");

    const id = created.body.response.id;
    const prepared = await browser.call<PhoneJson>(
      `/v1/me/phone_numbers/${id}/prepare_verification`,
      { strategy: "phone_code" }
    );
    expect(prepared.body.response.verification?.strategy).toBe("phone_code");
    expect(prepared.body.response.verification?.expire_at).toBeGreaterThan(
      Date.now()
    );

    const wrong = await browser.call<PhoneJson>(
      `/v1/me/phone_numbers/${id}/attempt_verification`,
      { code: "000000" }
    );
    expect(wrong.status).toBe(422);
    expect(wrong.body.errors?.[0]?.code).toBe("form_code_incorrect");

    const right = await browser.call<PhoneJson>(
      `/v1/me/phone_numbers/${id}/attempt_verification`,
      { code: "424242" }
    );
    expect(right.body.response.verification?.status).toBe("verified");

    // The Backend API (what the app server reads) sees the same check.
    const user = await clerk.users.getUser(browser.userId);
    const phone = user.phoneNumbers.find((p) => p.id === id);
    expect(phone?.verification?.status).toBe("verified");
    expect(phone?.verification?.strategy).toBe("phone_code");
    expect(phone?.verification?.expireAt ?? 0).toBeGreaterThan(Date.now());

    const updated = await clerk.users.updateUser(browser.userId, {
      primaryPhoneNumberID: id,
    });
    expect(updated.primaryPhoneNumberId).toBe(id);

    const me = await browser.call<{ primary_phone_number_id: string }>(
      "/v1/me",
      {},
      "GET"
    );
    expect(me.body.response.primary_phone_number_id).toBe(id);
  });

  test("a number on another account is refused with Clerk's form error, and a code is needed first", async () => {
    const owner = await signedInBrowser("phone.owner@example.com");
    const first = await owner.call<PhoneJson>("/v1/me/phone_numbers", {
      phone_number: "+12125550124",
    });
    const other = await signedInBrowser("phone.other@example.com");
    const taken = await other.call<PhoneJson>("/v1/me/phone_numbers", {
      phone_number: "+12125550124",
    });
    expect(taken.status).toBe(422);
    expect(taken.body.errors?.[0]?.code).toBe("form_identifier_exists");

    const early = await owner.call<PhoneJson>(
      `/v1/me/phone_numbers/${first.body.response.id}/attempt_verification`,
      { code: "424242" }
    );
    expect(early.status).toBe(422);
    expect(early.body.errors?.[0]?.code).toBe("verification_missing");

    const removed = await owner.call<{ deleted: boolean }>(
      `/v1/me/phone_numbers/${first.body.response.id}`,
      {},
      "DELETE"
    );
    expect(removed.body.response.deleted).toBe(true);
    expect((await clerk.users.getUser(owner.userId)).phoneNumbers).toHaveLength(
      0
    );
  });

  test("a phone added through the Backend API reads as an admin check, not a fresh code", async () => {
    const created = await clerk.users.createUser({
      emailAddress: ["admin.phone@example.com"],
    });
    const phone = await clerk.phoneNumbers.createPhoneNumber({
      userId: created.id,
      phoneNumber: "+12125550125",
      verified: true,
    });
    expect(phone.verification?.strategy).toBe("admin");
    expect(phone.verification?.expireAt ?? null).toBeNull();
  });
});
