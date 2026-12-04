import { randomBytes } from "node:crypto";
import { clerkError, json, type MockContext } from "../http";
import { serializeClient } from "../serialize/client";
import type { MockClient } from "../types";

export const DEV_BROWSER_COOKIE = "__clerk_db_jwt";

const readCookie = (request: Request, name: string): string | null => {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name || key?.startsWith(`${name}_`)) return rest.join("=");
  }
  return null;
};

/**
 * The dev browser token a Frontend API request carries: clerk-js puts it in
 * the `__clerk_db_jwt` query parameter on every call; the handshake and
 * same-origin proxied calls also bring it as a cookie.
 */
export const readDevBrowserToken = (context: MockContext): string | null =>
  context.url.searchParams.get(DEV_BROWSER_COOKIE) ||
  readCookie(context.request, DEV_BROWSER_COOKIE);

export const newDevBrowserToken = (): string =>
  `dvb_${randomBytes(18).toString("base64url")}`;

/** The browser this request comes from, or null when it has no dev browser yet. */
export const resolveBrowserClient = (
  context: MockContext
): MockClient | null => {
  const token = readDevBrowserToken(context);
  return token ? context.state.clientForDevBrowser(token) : null;
};

/** clerk-js answers this by creating a dev browser and retrying. */
export const devBrowserMissing = (): Response =>
  clerkError(401, "dev_browser_unauthenticated", "Browser unauthenticated");

/** The Frontend API envelope: the resource plus the browser's current client. */
export const fapiResponse = (
  context: MockContext,
  client: MockClient | null,
  response: unknown,
  status = 200
): Response =>
  json(
    {
      response,
      client: client ? serializeClient(context, client) : null,
    },
    status
  );

/** Runs `handler` with the request's browser, or asks clerk-js for a dev browser. */
export const withBrowserClient =
  (
    handler: (
      context: MockContext,
      client: MockClient,
      params: string[]
    ) => Response | Promise<Response>
  ) =>
  (context: MockContext, params: string[]) => {
    const client = resolveBrowserClient(context);
    return client ? handler(context, client, params) : devBrowserMissing();
  };
