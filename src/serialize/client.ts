import type { MockContext } from "../http";
import { mintSessionToken } from "../sessionToken";
import type { MockClient, MockSession, MockSignIn, MockUser } from "../types";
import { AVATAR_IMAGE_URL, serializeUser } from "./user";

/** The app origin a browser request came from, for the token's `azp`. */
export const requestOrigin = (context: MockContext): string | null =>
  context.request.headers.get("origin") ??
  context.request.headers.get("x-forwarded-origin") ??
  null;

const primaryIdentifier = (user: MockUser): string =>
  user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)
    ?.emailAddress ??
  user.emailAddresses[0]?.emailAddress ??
  user.username ??
  user.id;

/** A session as clerk-js reads it, with a fresh token in `last_active_token`. */
export const serializeFrontendSession = (
  context: MockContext,
  session: MockSession,
  user: MockUser
) => ({
  object: "session",
  id: session.id,
  status: session.status,
  expire_at: session.expireAt,
  abandon_at: session.abandonAt,
  last_active_at: session.lastActiveAt,
  last_active_organization_id: null,
  last_active_token: {
    object: "token",
    jwt: mintSessionToken({
      config: context.config,
      key: context.key,
      session,
      origin: requestOrigin(context),
    }),
  },
  factor_verification_age: [0, -1],
  actor: null,
  tasks: null,
  user: serializeUser(user, "frontend"),
  public_user_data: {
    first_name: user.firstName,
    last_name: user.lastName,
    image_url: AVATAR_IMAGE_URL,
    has_image: false,
    identifier: primaryIdentifier(user),
    username: user.username,
  },
  created_at: session.createdAt,
  updated_at: session.updatedAt,
});

export const serializeSignIn = (signIn: MockSignIn, user: MockUser) => {
  const identifier = primaryIdentifier(user);
  return {
    object: "sign_in_attempt",
    id: signIn.id,
    status: signIn.status,
    supported_identifiers: ["email_address"],
    identifier: signIn.identifier,
    supported_first_factors: [
      { strategy: "password", safe_identifier: identifier },
    ],
    supported_second_factors: null,
    first_factor_verification: signIn.firstFactorVerification,
    second_factor_verification: null,
    user_data: {
      first_name: user.firstName,
      last_name: user.lastName,
      image_url: AVATAR_IMAGE_URL,
      has_image: false,
    },
    created_session_id: signIn.createdSessionId,
    abandon_at: signIn.createdAt + 24 * 60 * 60 * 1000,
  };
};

export const serializeClient = (context: MockContext, client: MockClient) => {
  const sessions = context.state
    .activeSessionsFor(client)
    .map((session) => {
      const user = context.state.users.get(session.userId);
      return user ? serializeFrontendSession(context, session, user) : null;
    })
    .filter((session) => session !== null);
  const signIn = client.signInId
    ? context.state.signIns.get(client.signInId)
    : undefined;
  const signInUser = signIn
    ? context.state.users.get(signIn.userId)
    : undefined;
  return {
    object: "client",
    id: client.id,
    sessions,
    sign_in: signIn && signInUser ? serializeSignIn(signIn, signInUser) : null,
    sign_up: null,
    last_active_session_id: client.lastActiveSessionId,
    last_authentication_strategy: null,
    cookie_expires_at: null,
    captcha_bypass: true,
    created_at: client.createdAt,
    updated_at: client.updatedAt,
  };
};
