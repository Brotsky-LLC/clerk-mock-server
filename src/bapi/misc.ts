import { randomBytes } from "node:crypto";
import { json, notFound, type Route, route } from "../http";

export const bapiMiscRoutes: Route[] = [
  route("GET", "/v1/jwks", (context) => json({ keys: [context.key.jwk] })),
  // Bot protection does not exist here, so any token works; clerk-js and
  // `@clerk/testing` still ask for one before signing in.
  route("POST", "/v1/testing_tokens", () =>
    json({
      object: "testing_token",
      token: randomBytes(16).toString("hex"),
      expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
    })
  ),
  // `@clerk/backend` redeems the nonce the handshake redirect carried for the
  // cookies to set (see `fapi/handshake.ts`). Each nonce works once.
  route("GET", "/v1/clients/handshake_payload", (context) => {
    const nonce = context.url.searchParams.get("nonce") ?? "";
    const directives = context.state.handshakeNonces.get(nonce);
    if (!directives) return notFound("Handshake payload");
    context.state.handshakeNonces.delete(nonce);
    return json({ directives });
  }),
  route("GET", "/v1/clients/:id", (context, [clientId]) => {
    const client = context.state.clients.get(clientId);
    if (!client) return notFound("Client");
    return json({
      object: "client",
      id: client.id,
      session_ids: client.sessionIds,
      sessions: [],
      sign_in_id: client.signInId,
      sign_up_id: null,
      last_active_session_id: client.lastActiveSessionId,
      created_at: client.createdAt,
      updated_at: client.updatedAt,
    });
  }),
  route("GET", "/v1/instance", (context) =>
    json({
      object: "instance",
      id: "ins_clerk_mock",
      environment_type: "development",
      allowed_origins: null,
      frontend_api_host: context.config.frontendApiHost,
    })
  ),
];
