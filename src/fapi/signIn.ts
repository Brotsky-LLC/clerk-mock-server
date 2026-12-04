import {
  clerkError,
  type MockContext,
  notFound,
  type Route,
  route,
  stringField,
} from "../http";
import { newClerkId, passwordMatches } from "../ids";
import { serializeSignIn } from "../serialize/client";
import type { MockClient, MockSignIn, MockUser } from "../types";
import { fapiResponse, withBrowserClient } from "./browserClient";

const PASSWORD_INCORRECT =
  "Password is incorrect. Try again, or use another method.";

const formError = (code: string, message: string, paramName: string) =>
  clerkError(422, code, message, { param_name: paramName });

/** Completes a sign-in: a new active session becomes the browser's current one. */
const complete = (context: MockContext, signIn: MockSignIn) => {
  const session = context.state.createSession(signIn.userId, signIn.clientId);
  signIn.status = "complete";
  signIn.createdSessionId = session.id;
};

/** Checks a password attempt; returns an error response, or null when it is right. */
const checkPassword = (user: MockUser, password: string | undefined) => {
  if (user.locked) {
    return formError("user_locked", "Your account is locked.", "identifier");
  }
  if (!passwordMatches(user.passwordDigest, password ?? "")) {
    return formError("form_password_incorrect", PASSWORD_INCORRECT, "password");
  }
  if (user.passwordCompromised) {
    return formError(
      "form_password_pwned",
      "Password has been found in an online data breach.",
      "password"
    );
  }
  return null;
};

const respond = (
  context: MockContext,
  client: MockClient,
  signIn: MockSignIn
) => {
  const user = context.state.users.get(signIn.userId);
  return user
    ? fapiResponse(context, client, serializeSignIn(signIn, user))
    : notFound("User");
};

/** `ticket` strategy: a Backend API sign-in token signs the user straight in. */
const startWithTicket = (
  context: MockContext,
  client: MockClient,
  ticket: string
) => {
  const token = context.state.signInTokens.get(ticket);
  if (!token || token.status !== "pending") {
    return formError(
      "ticket_invalid",
      "The sign-in link is invalid.",
      "ticket"
    );
  }
  token.status = "accepted";
  token.updatedAt = Date.now();
  const user = context.state.users.get(token.userId);
  if (!user) return notFound("User");
  const signIn = newSignIn(client, user, user.primaryEmailAddressId ?? user.id);
  context.state.signIns.set(signIn.id, signIn);
  client.signInId = signIn.id;
  signIn.firstFactorVerification = { status: "verified", strategy: "ticket" };
  complete(context, signIn);
  return respond(context, client, signIn);
};

const newSignIn = (
  client: MockClient,
  user: MockUser,
  identifier: string
): MockSignIn => ({
  id: newClerkId("sia"),
  clientId: client.id,
  userId: user.id,
  identifier,
  status: "needs_first_factor",
  firstFactorVerification: null,
  createdSessionId: null,
  createdAt: Date.now(),
});

export const fapiSignInRoutes: Route[] = [
  route(
    "POST",
    "/v1/client/sign_ins",
    withBrowserClient(async (context, client) => {
      const body = await context.body();
      const ticket = stringField(body, "ticket");
      if (stringField(body, "strategy") === "ticket" && ticket) {
        return startWithTicket(context, client, ticket);
      }
      const identifier = stringField(body, "identifier") ?? "";
      const user = context.state.findUserByEmail(identifier);
      if (!user || user.banned) {
        return formError(
          "form_identifier_not_found",
          "Couldn't find your account.",
          "identifier"
        );
      }
      const signIn = newSignIn(client, user, identifier.trim().toLowerCase());
      context.state.signIns.set(signIn.id, signIn);
      client.signInId = signIn.id;
      const password = stringField(body, "password");
      if (password !== undefined) {
        const error = checkPassword(user, password);
        if (error) return error;
        signIn.firstFactorVerification = {
          status: "verified",
          strategy: "password",
        };
        complete(context, signIn);
      }
      return respond(context, client, signIn);
    })
  ),
  route(
    "GET",
    "/v1/client/sign_ins/:id",
    withBrowserClient((context, client, [id]) => {
      const signIn = context.state.signIns.get(id);
      return signIn?.clientId === client.id
        ? respond(context, client, signIn)
        : notFound("Sign in");
    })
  ),
  route(
    "POST",
    "/v1/client/sign_ins/:id/prepare_first_factor",
    withBrowserClient((context, client, [id]) => {
      const signIn = context.state.signIns.get(id);
      return signIn?.clientId === client.id
        ? respond(context, client, signIn)
        : notFound("Sign in");
    })
  ),
  route(
    "POST",
    "/v1/client/sign_ins/:id/attempt_first_factor",
    withBrowserClient(async (context, client, [id]) => {
      const signIn = context.state.signIns.get(id);
      const user = signIn ? context.state.users.get(signIn.userId) : undefined;
      if (!signIn || signIn.clientId !== client.id || !user)
        return notFound("Sign in");
      const body = await context.body();
      if (stringField(body, "strategy") !== "password") {
        return formError(
          "strategy_for_user_invalid",
          "The mock Clerk server only supports password sign-in.",
          "strategy"
        );
      }
      const error = checkPassword(user, stringField(body, "password"));
      if (error) return error;
      signIn.firstFactorVerification = {
        status: "verified",
        strategy: "password",
      };
      complete(context, signIn);
      return respond(context, client, signIn);
    })
  ),
];
