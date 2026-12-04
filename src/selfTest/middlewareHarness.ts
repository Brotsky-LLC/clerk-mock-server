import { createClerkClient } from "@clerk/backend";
import type { startClerkMock } from "../server";

export const APP_ORIGIN = "http://app.test";
export const PASSWORD = "correct horse battery";

type RunningMock = ReturnType<typeof startClerkMock>;

/**
 * Drives `@clerk/backend`'s `authenticateRequest` (what `clerkMiddleware`
 * runs) against a running mock, the way the app is wired: Frontend API behind
 * a relative `/__clerk` proxy, Backend API at `CLERK_API_URL`.
 */
export const createMiddlewareHarness = (mock: RunningMock) => {
  const clerk = createClerkClient({
    secretKey: mock.config.secretKey,
    publishableKey: mock.publishableKey,
    apiUrl: mock.url,
  });

  const documentRequest = (pathAndQuery: string, cookies: string[] = []) =>
    new Request(`${APP_ORIGIN}${pathAndQuery}`, {
      headers: {
        accept: "text/html",
        "sec-fetch-dest": "document",
        ...(cookies.length ? { cookie: cookies.join("; ") } : {}),
      },
    });

  const authenticate = (pathAndQuery: string, cookies: string[] = []) =>
    clerk.authenticateRequest(documentRequest(pathAndQuery, cookies), {
      proxyUrl: `${APP_ORIGIN}/__clerk`,
    });

  /** Follows a handshake redirect through the mock; returns where it sends the browser back. */
  const followHandshake = async (location: string): Promise<URL> => {
    const response = await fetch(
      location.replace(`${APP_ORIGIN}/__clerk`, mock.url),
      {
        redirect: "manual",
      }
    );
    if (response.status !== 307) {
      throw new Error(`handshake answered ${response.status}`);
    }
    return new URL(response.headers.get("location") ?? "");
  };

  /** One full page load: middleware, handshake when asked, then the page again. */
  const loadPage = async (path: string, cookies: string[] = []) => {
    const first = await authenticate(path, cookies);
    if (first.status !== "handshake") return { first, final: first };
    const back = await followHandshake(first.headers.get("location") ?? "");
    const final = await authenticate(back.pathname + back.search, cookies);
    return { first, final, back };
  };

  /**
   * Signs in with a password through the Frontend API, as clerk-js does, on
   * the given dev browser (a new one when none is passed).
   */
  const signIn = async (
    email: string,
    password = PASSWORD,
    devBrowserToken?: string
  ) => {
    const devBrowser = devBrowserToken
      ? { id: devBrowserToken }
      : ((await (
          await fetch(`${mock.url}/v1/dev_browser`, { method: "POST" })
        ).json()) as { id: string });
    const response = await fetch(
      `${mock.url}/v1/client/sign_ins?__clerk_db_jwt=${devBrowser.id}`,
      {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          origin: APP_ORIGIN,
        },
        body: new URLSearchParams({
          identifier: email,
          password,
          strategy: "password",
        }),
      }
    );
    const body = (await response.json()) as {
      response?: { status?: string };
      client?: {
        last_active_session_id?: string;
        sessions?: Array<{ last_active_token: { jwt: string } }>;
      };
      errors?: Array<{ code: string }>;
    };
    return {
      status: response.status,
      body,
      devBrowserToken: devBrowser.id,
      sessionId: body.client?.last_active_session_id ?? "",
      sessionToken: body.client?.sessions?.[0]?.last_active_token.jwt ?? "",
    };
  };

  return { clerk, authenticate, loadPage, signIn };
};

export const cookieNames = (headers: Headers): string[] =>
  headers.getSetCookie().map((cookie) => cookie.split(";")[0] ?? "");
