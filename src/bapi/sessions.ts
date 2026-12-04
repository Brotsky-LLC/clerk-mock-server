import { randomBytes } from "node:crypto";
import {
  json,
  type MockContext,
  notFound,
  type Route,
  route,
  stringField,
} from "../http";
import { newClerkId } from "../ids";
import { decodeJwtPayload } from "../keys";
import { serializeBackendSession } from "../serialize/session";
import { mintSessionToken } from "../sessionToken";
import type { MockSession, MockSignInToken } from "../types";

/** Sessions made through the Backend API belong to no browser. */
export const BACKEND_CLIENT_ID = "client_backend_api";

const withSession =
  (
    handler: (
      context: MockContext,
      session: MockSession
    ) => Response | Promise<Response>
  ) =>
  (context: MockContext, [sessionId]: string[]) => {
    const session = context.state.sessions.get(sessionId);
    return session ? handler(context, session) : notFound("Session");
  };

const serializeSignInToken = (token: MockSignInToken, origin: string) => ({
  object: "sign_in_token",
  id: token.id,
  user_id: token.userId,
  token: token.token,
  status: token.status,
  url: `${origin}/v1/tickets/accept?ticket=${token.token}`,
  created_at: token.createdAt,
  updated_at: token.updatedAt,
});

export const bapiSessionRoutes: Route[] = [
  route("GET", "/v1/sessions", (context) => {
    const { searchParams } = context.url;
    const userId = searchParams.get("user_id");
    const clientId = searchParams.get("client_id");
    const status = searchParams.get("status");
    const sessions = [...context.state.sessions.values()]
      .filter(
        (s) =>
          (!userId || s.userId === userId) &&
          (!clientId || s.clientId === clientId) &&
          (!status || s.status === status)
      )
      .sort((a, b) => b.createdAt - a.createdAt)
      .map(serializeBackendSession);
    return json({ data: sessions, total_count: sessions.length });
  }),
  route("POST", "/v1/sessions", async (context) => {
    const userId = stringField(await context.body(), "user_id") ?? "";
    if (!context.state.users.has(userId)) return notFound("User");
    return json(
      serializeBackendSession(
        context.state.createSession(userId, BACKEND_CLIENT_ID)
      )
    );
  }),
  route(
    "GET",
    "/v1/sessions/:id",
    withSession((_, s) => json(serializeBackendSession(s)))
  ),
  route(
    "POST",
    "/v1/sessions/:id/revoke",
    withSession((context, session) => {
      context.state.endSession(session.id, "revoked");
      return json(serializeBackendSession(session));
    })
  ),
  route(
    "POST",
    "/v1/sessions/:id/verify",
    withSession(async (context, session) => {
      const token = stringField(await context.body(), "token") ?? "";
      return decodeJwtPayload(token)?.sid === session.id
        ? json(serializeBackendSession(session))
        : notFound("Session");
    })
  ),
  route(
    "POST",
    "/v1/sessions/:id/tokens",
    withSession(async (context, session) => {
      const ttl = Number((await context.body()).expires_in_seconds);
      return json({
        object: "token",
        jwt: mintSessionToken({
          config: context.config,
          key: context.key,
          session,
          ...(Number.isFinite(ttl) && ttl > 0 ? { ttlSeconds: ttl } : {}),
        }),
      });
    })
  ),
  route("POST", "/v1/sign_in_tokens", async (context) => {
    const userId = stringField(await context.body(), "user_id") ?? "";
    if (!context.state.users.has(userId)) return notFound("User");
    const now = Date.now();
    const token: MockSignInToken = {
      id: newClerkId("sit"),
      userId,
      token: randomBytes(24).toString("base64url"),
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };
    context.state.signInTokens.set(token.token, token);
    return json(serializeSignInToken(token, context.url.origin));
  }),
  route("POST", "/v1/sign_in_tokens/:id/revoke", (context, [id]) => {
    const token = [...context.state.signInTokens.values()].find(
      (t) => t.id === id
    );
    if (!token) return notFound("Sign in token");
    token.status = "revoked";
    token.updatedAt = Date.now();
    return json(serializeSignInToken(token, context.url.origin));
  }),
];
