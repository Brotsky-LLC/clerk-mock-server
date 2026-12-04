import {
  clerkError,
  type MockContext,
  notFound,
  type Route,
  route,
  stringField,
} from "../http";
import { serializePhoneNumber, serializeUser } from "../serialize/user";
import type { MockClient, MockPhoneNumber, MockUser } from "../types";
import { newPhoneNumber } from "../userMutations";
import { fapiResponse, withBrowserClient } from "./browserClient";

/**
 * the code every phone accepts. It is the code Clerk's own
 * development instances accept for their fictional test numbers, so a spec
 * reads the same against the mock and against hosted Clerk. No text is sent.
 */
export const MOCK_PHONE_CODE = "424242";

/** How long a prepared code works, as in Clerk. */
const PHONE_CODE_TTL_MS = 10 * 60 * 1000;
const PHONE_CODE_MAX_ATTEMPTS = 5;

/**
 * The signed-in user a `/v1/me` call is for: the session clerk-js names in
 * `_clerk_session_id`, else the browser's last active one. Anything else
 * (another browser's session, no session) is a 401, as in Clerk.
 */
const onSignedInUser = (
  handler: (
    context: MockContext,
    client: MockClient,
    user: MockUser,
    params: string[]
  ) => Response | Promise<Response>
) =>
  withBrowserClient((context, client, params) => {
    const sessionId =
      context.url.searchParams.get("_clerk_session_id") ??
      client.lastActiveSessionId;
    const session = sessionId ? context.state.sessions.get(sessionId) : null;
    const user =
      session?.clientId === client.id && session.status === "active"
        ? context.state.users.get(session.userId)
        : undefined;
    return user
      ? handler(context, client, user, params)
      : clerkError(401, "signed_out", "You are signed out");
  });

/** A `/v1/me/phone_numbers/:id` route on the signed-in user's own phone. */
const onOwnPhone = (
  handler: (
    context: MockContext,
    client: MockClient,
    user: MockUser,
    phone: MockPhoneNumber
  ) => Response | Promise<Response>
) =>
  onSignedInUser((context, client, user, [id]) => {
    const phone = user.phoneNumbers.find((p) => p.id === id);
    return phone
      ? handler(context, client, user, phone)
      : notFound("Phone number");
  });

const touched = (
  context: MockContext,
  user: MockUser,
  phone?: MockPhoneNumber
) => {
  user.updatedAt = Date.now();
  if (phone) phone.updatedAt = user.updatedAt;
  context.state.persist();
};

const createPhone = onSignedInUser(async (context, client, user) => {
  const number = stringField(await context.body(), "phone_number");
  if (!number || !/^\+[1-9]\d{6,14}$/.test(number)) {
    return clerkError(
      422,
      "form_param_format_invalid",
      "Enter a valid phone number"
    );
  }
  if (context.state.findUserByPhoneNumber(number)) {
    return clerkError(
      422,
      "form_identifier_exists",
      "That phone number is taken. Please try another."
    );
  }
  const phone = newPhoneNumber(number, false);
  user.phoneNumbers.push(phone);
  touched(context, user, phone);
  return fapiResponse(context, client, serializePhoneNumber(phone));
});

const prepare = onOwnPhone((context, client, user, phone) => {
  phone.verified = false;
  phone.verificationStrategy = "phone_code";
  phone.verificationExpireAt = Date.now() + PHONE_CODE_TTL_MS;
  phone.verificationAttempts = 0;
  touched(context, user, phone);
  return fapiResponse(context, client, serializePhoneNumber(phone));
});

const attempt = onOwnPhone(async (context, client, user, phone) => {
  if (
    phone.verificationStrategy !== "phone_code" ||
    !phone.verificationExpireAt
  ) {
    return clerkError(422, "verification_missing", "Ask for a code first");
  }
  if (phone.verificationExpireAt <= Date.now()) {
    return clerkError(422, "verification_expired", "This code has expired");
  }
  const attempts = (phone.verificationAttempts ?? 0) + 1;
  phone.verificationAttempts = attempts;
  if (attempts > PHONE_CODE_MAX_ATTEMPTS) {
    touched(context, user, phone);
    return clerkError(422, "verification_failed", "Too many failed attempts");
  }
  if (stringField(await context.body(), "code") !== MOCK_PHONE_CODE) {
    touched(context, user, phone);
    return clerkError(422, "form_code_incorrect", "Incorrect code");
  }
  phone.verified = true;
  touched(context, user, phone);
  return fapiResponse(context, client, serializePhoneNumber(phone));
});

const removePhone = onOwnPhone((context, client, user, phone) => {
  user.phoneNumbers = user.phoneNumbers.filter((p) => p.id !== phone.id);
  if (user.primaryPhoneNumberId === phone.id) user.primaryPhoneNumberId = null;
  touched(context, user);
  return fapiResponse(context, client, {
    object: "phone_number",
    id: phone.id,
    deleted: true,
  });
});

/**
 * the signed-in user's own phone numbers, as clerk-js's
 * `user.createPhoneNumber`, `phone.prepareVerification`,
 * `phone.attemptVerification`, `phone.destroy` and `user.reload` call them.
 * Codes are never sent; {@link MOCK_PHONE_CODE} is the only right one.
 */
export const fapiMePhoneRoutes: Route[] = [
  route(
    "GET",
    "/v1/me",
    onSignedInUser((context, client, user) =>
      fapiResponse(context, client, serializeUser(user, "frontend"))
    )
  ),
  route("POST", "/v1/me/phone_numbers", createPhone),
  route("POST", "/v1/me/phone_numbers/:id/prepare_verification", prepare),
  route("POST", "/v1/me/phone_numbers/:id/attempt_verification", attempt),
  route("DELETE", "/v1/me/phone_numbers/:id", removePhone),
];
