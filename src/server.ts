import { bapiIdentifierRoutes } from "./bapi/identifiers";
import { bapiMiscRoutes } from "./bapi/misc";
import { bapiSessionRoutes } from "./bapi/sessions";
import { bapiUserRoutes } from "./bapi/users";
import { clerkJsRoutes } from "./clerkJs/serveClerkJs";
import { buildPublishableKey, type ClerkMockConfig } from "./config";
import { fapiClientRoutes } from "./fapi/clientRoutes";
import { fapiHandshakeRoutes } from "./fapi/handshake";
import { fapiMePhoneRoutes } from "./fapi/mePhoneNumbers";
import { fapiSignInRoutes } from "./fapi/signIn";
import { fapiSignUpRoutes } from "./fapi/signUp";
import {
  clerkError,
  json,
  type MockContext,
  matchRoute,
  type Route,
  readBody,
} from "./http";
import { createSigningKey, type SigningKey } from "./keys";
import { ClerkMockState } from "./state";

const BACKEND_ROUTES: Route[] = [
  ...bapiUserRoutes,
  ...bapiIdentifierRoutes,
  ...bapiSessionRoutes,
  ...bapiMiscRoutes,
];
const FRONTEND_ROUTES: Route[] = [
  ...fapiHandshakeRoutes,
  ...fapiSignInRoutes,
  ...fapiSignUpRoutes,
  ...fapiClientRoutes,
  ...fapiMePhoneRoutes,
  ...clerkJsRoutes,
];

export interface ClerkMock {
  config: ClerkMockConfig;
  state: ClerkMockState;
  key: SigningKey;
  publishableKey: string;
  /** Answers one request; `Bun.serve({ fetch })` or a test can call it directly. */
  fetch: (request: Request) => Promise<Response>;
}

/** CORS for direct (unproxied) browser calls; proxied calls are same-origin. */
const withCors = (request: Request, response: Response): Response => {
  const origin = request.headers.get("origin");
  if (!origin) return response;
  const headers = new Headers(response.headers);
  // The body is re-streamed, so the original length no longer applies.
  headers.delete("content-length");
  headers.set("access-control-allow-origin", origin);
  headers.set("access-control-allow-credentials", "true");
  headers.set("vary", "origin");
  return new Response(response.body, { status: response.status, headers });
};

const preflight = (request: Request): Response =>
  new Response(null, {
    status: 204,
    headers: {
      "access-control-allow-origin": request.headers.get("origin") ?? "*",
      "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "access-control-allow-headers":
        request.headers.get("access-control-request-headers") ?? "*",
      "access-control-max-age": "600",
    },
  });

export const createClerkMock = (config: ClerkMockConfig): ClerkMock => {
  const state = new ClerkMockState(config.stateFile);
  const key = createSigningKey();
  const publishableKey = buildPublishableKey(config.frontendApiHost);

  const handle = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    // clerk-js tunnels PATCH/DELETE through POST with `_method`.
    const method = (
      url.searchParams.get("_method") ?? request.method
    ).toUpperCase();
    let bodyPromise: Promise<Record<string, unknown>> | null = null;
    const context: MockContext = {
      request,
      url,
      method,
      config,
      state,
      key,
      body: () => {
        bodyPromise ??= readBody(request);
        return bodyPromise;
      },
    };
    if (url.pathname === "/__mock/health") {
      return json({
        ok: true,
        users: state.users.size,
        publishable_key: publishableKey,
      });
    }
    const backend = matchRoute(BACKEND_ROUTES, method, url.pathname);
    if (backend) {
      const authorization = request.headers.get("authorization");
      if (authorization !== `Bearer ${config.secretKey}`) {
        return clerkError(401, "authentication_invalid", "Invalid secret key");
      }
      return backend.handler(context, backend.params);
    }
    const frontend = matchRoute(FRONTEND_ROUTES, method, url.pathname);
    if (frontend) return frontend.handler(context, frontend.params);
    return clerkError(
      404,
      "resource_not_found",
      `The mock Clerk server does not implement ${method} ${url.pathname}`
    );
  };

  return {
    config,
    state,
    key,
    publishableKey,
    fetch: async (request) => {
      if (request.method === "OPTIONS") return preflight(request);
      try {
        return withCors(request, await handle(request));
      } catch (error) {
        console.error("[clerk-mock]", request.method, request.url, error);
        return clerkError(500, "internal_clerk_error", String(error));
      }
    },
  };
};

/** Starts the mock on `config.port` and returns it with the bound URL. */
export const startClerkMock = (config: ClerkMockConfig) => {
  const mock = createClerkMock(config);
  const server = Bun.serve({
    port: config.port,
    hostname: config.hostname,
    fetch: mock.fetch,
  });
  return {
    ...mock,
    url: `http://${config.hostname}:${server.port}`,
    stop: () => server.stop(true),
  };
};
