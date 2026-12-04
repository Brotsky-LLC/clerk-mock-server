/**
 * Settings for one mock Clerk instance. Everything has a default, so
 * `bun src/cli.ts` runs with no environment at all.
 */
export interface ClerkMockConfig {
  /** Port the HTTP server binds (0 picks a free port). */
  port: number;
  /** Host the HTTP server binds. */
  hostname: string;
  /**
   * The Frontend API host the publishable key encodes. Session tokens use
   * `https://<host>` as their issuer, which is how `@clerk/backend` decides a
   * token belongs to this instance. It never has to resolve: the app reaches
   * the Frontend API through `NEXT_PUBLIC_CLERK_PROXY_URL` instead.
   */
  frontendApiHost: string;
  /** Secret key every Backend API call must send as a Bearer token. */
  secretKey: string;
  /** Lifetime of a session token, in seconds (Clerk's default is 60). */
  sessionTokenTtlSeconds: number;
  /** JSON file that keeps users across restarts; null keeps them in memory. */
  stateFile: string | null;
  /** Directory holding clerk-js's `dist/` (see `fetchClerkJs.ts`); null disables it. */
  clerkJsDir: string | null;
}

/**
 * clerk-js only sets up a dev browser when the Frontend API host ends in one of
 * Clerk's development suffixes (`.accounts.dev`, as real development instances
 * do), so the default has to look like one. Nothing ever connects to it: the
 * app reaches the mock through its `/__clerk` proxy and `CLERK_API_URL`.
 */
const DEFAULT_FRONTEND_API_HOST = "clerk-mock.clerk.accounts.dev";

/** `pk_test_` + base64("<frontend api host>$"), the shape Clerk issues. */
export const buildPublishableKey = (frontendApiHost: string): string =>
  `pk_test_${Buffer.from(`${frontendApiHost}$`).toString("base64")}`;

const readNumber = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value);
  return value && Number.isFinite(parsed) ? parsed : fallback;
};

/** Reads `CLERK_MOCK_*` variables; anything unset falls back to a default. */
export const resolveClerkMockConfig = (
  env: Record<string, string | undefined> = process.env
): ClerkMockConfig => ({
  port: readNumber(env.CLERK_MOCK_PORT, 4010),
  hostname: env.CLERK_MOCK_HOST || "127.0.0.1",
  frontendApiHost:
    env.CLERK_MOCK_FRONTEND_API_HOST || DEFAULT_FRONTEND_API_HOST,
  secretKey: env.CLERK_MOCK_SECRET_KEY || "sk_test_clerk_mock",
  sessionTokenTtlSeconds: readNumber(env.CLERK_MOCK_SESSION_TTL_SECONDS, 60),
  stateFile: env.CLERK_MOCK_STATE_FILE || null,
  clerkJsDir: env.CLERK_MOCK_CLERK_JS_DIR || null,
});
