import { createHash, randomBytes } from "node:crypto";
import { buildPublishableKey } from "../config";
import { clerkError, type MockContext, type Route, route } from "../http";
import { signJwt } from "../keys";
import { mintSessionToken } from "../sessionToken";
import type { MockClient } from "../types";
import {
  DEV_BROWSER_COOKIE,
  newDevBrowserToken,
  readDevBrowserToken,
} from "./browserClient";

/** The `_<suffix>` Clerk appends to cookie names: sha-1 of the publishable key, base64url, 8 chars. */
export const cookieSuffix = (publishableKey: string): string =>
  createHash("sha1")
    .update(publishableKey)
    .digest("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .substring(0, 8);

const cookie = (name: string, value: string, maxAgeSeconds?: number) =>
  `${name}=${value}; Path=/; SameSite=Lax${
    maxAgeSeconds === undefined ? "" : `; Max-Age=${maxAgeSeconds}`
  }`;

/**
 * The cookies the app's middleware sets once it redeems the handshake: the
 * dev browser, `__client_uat` (when the browser last signed in, 0 when signed
 * out) and `__session` (a fresh token, or cleared).
 *
 * Each is written both plain and with the instance suffix, whatever the
 * request's `suffixed_cookies` says. clerk-js writes `__session_<suffix>` and
 * `__client_uat_<suffix>` after a sign-in but never rewrites a dev browser it
 * already has, so a plain-only `__clerk_db_jwt` from the first handshake left
 * the middleware reading suffixed cookies with no suffixed dev browser:
 * `dev-browser-missing`, and every signed-in page bounced to /sign-in.
 */
const handshakeDirectives = (
  context: MockContext,
  client: MockClient
): string[] => {
  const session = client.lastActiveSessionId
    ? context.state.sessions.get(client.lastActiveSessionId)
    : undefined;
  const active = session?.status === "active" ? session : undefined;
  const values: Array<[string, string, number | undefined]> = [
    [DEV_BROWSER_COOKIE, client.devBrowserToken, 60 * 60 * 24 * 365],
    [
      "__client_uat",
      active ? String(Math.floor(active.createdAt / 1000)) : "0",
      60 * 60 * 24 * 365,
    ],
    active
      ? [
          "__session",
          mintSessionToken({
            config: context.config,
            key: context.key,
            session: active,
            origin: new URL(
              context.url.searchParams.get("redirect_url") ?? context.url.href
            ).origin,
          }),
          undefined,
        ]
      : ["__session", "", 0],
  ];
  const suffix = cookieSuffix(
    buildPublishableKey(context.config.frontendApiHost)
  );
  return values.flatMap(([name, value, maxAge]) => [
    cookie(name, value, maxAge),
    cookie(`${name}_${suffix}`, value, maxAge),
  ]);
};

/**
 * `GET /v1/client/handshake`. The app's middleware sends a document request
 * here when it cannot tell whether the browser is signed in (no dev browser
 * yet, an expired token, …). The mock answers like Clerk's `nonce` format:
 * it stores the cookie directives under a one-time nonce and redirects back
 * with `__clerk_handshake_nonce`, which the middleware redeems through
 * `GET /v1/clients/handshake_payload`. The `token` format signs the
 * directives into `__clerk_handshake` instead.
 */
const handshake = (context: MockContext): Response => {
  const redirectUrl = context.url.searchParams.get("redirect_url");
  if (!redirectUrl) {
    return clerkError(400, "form_param_missing", "redirect_url is required");
  }
  const devBrowserToken = readDevBrowserToken(context) ?? newDevBrowserToken();
  const client = context.state.clientForDevBrowser(devBrowserToken);
  const directives = handshakeDirectives(context, client);
  const target = new URL(redirectUrl);
  if (context.url.searchParams.get("format") === "nonce") {
    const nonce = randomBytes(24).toString("base64url");
    context.state.handshakeNonces.set(nonce, directives);
    target.searchParams.set("__clerk_handshake_nonce", nonce);
  } else {
    target.searchParams.set(
      "__clerk_handshake",
      signJwt(context.key, { handshake: directives })
    );
  }
  target.searchParams.set(DEV_BROWSER_COOKIE, devBrowserToken);
  return new Response(null, {
    status: 307,
    headers: { location: target.toString(), "cache-control": "no-store" },
  });
};

export const fapiHandshakeRoutes: Route[] = [
  route("GET", "/v1/client/handshake", handshake),
];
