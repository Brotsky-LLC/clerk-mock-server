import { json, type MockContext, notFound, type Route, route } from "../http";
import {
  requestOrigin,
  serializeClient,
  serializeFrontendSession,
} from "../serialize/client";
import { serializeEnvironment } from "../serialize/environment";
import { mintSessionToken } from "../sessionToken";
import type { MockClient } from "../types";
import {
  fapiResponse,
  newDevBrowserToken,
  resolveBrowserClient,
  withBrowserClient,
} from "./browserClient";

const environment = (context: MockContext) =>
  fapiResponse(context, resolveBrowserClient(context), serializeEnvironment());

/** `GET /v1/client`: the client is both the resource and the envelope's client. */
const currentClient = withBrowserClient((context, client) => {
  const serialized = serializeClient(context, client);
  return json({ response: serialized, client: serialized });
});

/** Ends every session on the browser (sign out of all). */
const signOutAll = withBrowserClient((context, client) => {
  for (const session of context.state.activeSessionsFor(client)) {
    context.state.endSession(session.id, "ended");
  }
  client.signInId = null;
  return currentClient(context, []);
});

/** A session route on this browser's own session; anything else is a 404. */
const onOwnSession = (
  handler: (
    context: MockContext,
    client: MockClient,
    sessionId: string
  ) => Response | Promise<Response>
) =>
  withBrowserClient((context, client, [sessionId]) =>
    context.state.sessions.get(sessionId)?.clientId === client.id
      ? handler(context, client, sessionId)
      : notFound("Session")
  );

const sessionResponse = (
  context: MockContext,
  client: MockClient,
  sessionId: string
) => {
  const session = context.state.sessions.get(sessionId);
  const user = session ? context.state.users.get(session.userId) : undefined;
  if (!session || !user) return notFound("Session");
  return fapiResponse(
    context,
    client,
    serializeFrontendSession(context, session, user)
  );
};

const endSession = (status: "ended" | "removed") =>
  onOwnSession((context, client, sessionId) => {
    context.state.endSession(sessionId, status);
    return sessionResponse(context, client, sessionId);
  });

const sessionToken = onOwnSession((context, _client, sessionId) => {
  const session = context.state.sessions.get(sessionId);
  if (session?.status !== "active") return notFound("Session");
  session.lastActiveAt = Date.now();
  return json({
    object: "token",
    jwt: mintSessionToken({
      config: context.config,
      key: context.key,
      session,
      origin: requestOrigin(context),
    }),
  });
});

export const fapiClientRoutes: Route[] = [
  route("POST", "/v1/dev_browser", (context) => {
    const token = newDevBrowserToken();
    context.state.clientForDevBrowser(token);
    return json({ object: "dev_browser", id: token }, 200, {
      "clerk-db-jwt": token,
    });
  }),
  route("GET", "/v1/environment", environment),
  route("PATCH", "/v1/environment", environment),
  route("GET", "/v1/client", currentClient),
  route("PUT", "/v1/client", currentClient),
  route("POST", "/v1/client", currentClient),
  route("DELETE", "/v1/client", signOutAll),
  route("DELETE", "/v1/client/sessions", signOutAll),
  route(
    "POST",
    "/v1/client/sessions/:id/touch",
    onOwnSession((context, client, sessionId) => {
      const session = context.state.sessions.get(sessionId);
      if (session?.status === "active") {
        session.lastActiveAt = Date.now();
        client.lastActiveSessionId = session.id;
      }
      return sessionResponse(context, client, sessionId);
    })
  ),
  route("POST", "/v1/client/sessions/:id/end", endSession("ended")),
  route("POST", "/v1/client/sessions/:id/remove", endSession("removed")),
  route("POST", "/v1/client/sessions/:id/tokens", sessionToken),
  route("POST", "/v1/client/sessions/:id/tokens/:template", sessionToken),
  route("GET", "/v1/me/organization_memberships", (context) =>
    fapiResponse(context, resolveBrowserClient(context), {
      data: [],
      total_count: 0,
    })
  ),
  route("GET", "/v1/me/organization_invitations", (context) =>
    fapiResponse(context, resolveBrowserClient(context), {
      data: [],
      total_count: 0,
    })
  ),
  route("GET", "/v1/me/organization_suggestions", (context) =>
    fapiResponse(context, resolveBrowserClient(context), {
      data: [],
      total_count: 0,
    })
  ),
];
