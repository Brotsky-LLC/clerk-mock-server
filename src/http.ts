import type { ClerkMockConfig } from "./config";
import type { SigningKey } from "./keys";
import type { ClerkMockState } from "./state";

/** What every route handler gets. */
export interface MockContext {
  request: Request;
  url: URL;
  method: string;
  config: ClerkMockConfig;
  state: ClerkMockState;
  key: SigningKey;
  /** The request body as a flat record (JSON or form-encoded), read once. */
  body: () => Promise<Record<string, unknown>>;
}

/** A handler answers its route, or returns null to let the next one try. */
export type RouteHandler = (
  context: MockContext,
  params: string[]
) => Promise<Response> | Response;

export interface Route {
  method: string;
  pattern: RegExp;
  handler: RouteHandler;
}

/** `route("GET", "/v1/users/:id", h)` → a Route whose params are the `:` segments. */
export const route = (
  method: string,
  path: string,
  handler: RouteHandler
): Route => ({
  method,
  pattern: new RegExp(`^${path.replace(/:[a-z_]+/gi, "([^/]+)")}/?$`),
  handler,
});

export const matchRoute = (
  routes: Route[],
  method: string,
  pathname: string
): { handler: RouteHandler; params: string[] } | null => {
  for (const candidate of routes) {
    if (candidate.method !== method) continue;
    const match = candidate.pattern.exec(pathname);
    if (match) {
      return {
        handler: candidate.handler,
        params: match.slice(1).map(decodeURIComponent),
      };
    }
  }
  return null;
};

export const json = (
  data: unknown,
  status = 200,
  headers: Record<string, string> = {}
): Response =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

/** Clerk's error envelope: `{ errors: [{ code, message, long_message }] }`. */
export const clerkError = (
  status: number,
  code: string,
  message: string,
  meta: Record<string, unknown> = {}
): Response =>
  json(
    {
      errors: [{ code, message, long_message: message, meta }],
      clerk_trace_id: "clerk-mock",
    },
    status
  );

export const notFound = (what: string): Response =>
  clerkError(404, "resource_not_found", `${what} not found`);

/** Reads a JSON or form-encoded body into a flat record. */
export const readBody = async (
  request: Request
): Promise<Record<string, unknown>> => {
  const contentType = request.headers.get("content-type") ?? "";
  const raw = await request.text();
  if (!raw) return {};
  if (contentType.includes("application/json")) {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(raw));
};

/** Reads a string field, treating "" and non-strings as absent. */
export const stringField = (
  body: Record<string, unknown>,
  key: string
): string | undefined => {
  const value = body[key];
  return typeof value === "string" && value !== "" ? value : undefined;
};

/** Reads a boolean field from JSON (`true`) or a form (`"true"`). */
export const booleanField = (
  body: Record<string, unknown>,
  key: string
): boolean | undefined => {
  const value = body[key];
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return undefined;
};
