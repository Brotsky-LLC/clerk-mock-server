#!/usr/bin/env bun
import { resolveClerkMockConfig } from "./config";
import { startClerkMock } from "./server";

/**
 * `bun src/cli.ts` starts the mock and prints the app
 * environment that points at it. See the package README for the wiring.
 */
const mock = startClerkMock(resolveClerkMockConfig());

console.log(`[clerk-mock] listening on ${mock.url}`);
console.log("[clerk-mock] app environment:");
console.log(`  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${mock.publishableKey}`);
console.log(`  CLERK_SECRET_KEY=${mock.config.secretKey}`);
console.log(`  CLERK_API_URL=${mock.url}`);
console.log(`  CLERK_MOCK_URL=${mock.url}`);
console.log("  NEXT_PUBLIC_CLERK_PROXY_URL=/__clerk");
console.log(
  "  NEXT_PUBLIC_CLERK_JS_URL=/__clerk/npm/@clerk/clerk-js@5/dist/clerk.browser.js"
);
if (!mock.config.clerkJsDir) {
  console.warn(
    "[clerk-mock] CLERK_MOCK_CLERK_JS_DIR is unset, so the sign-in UI cannot load. Run `bun run fetch-clerk-js`."
  );
}

const shutdown = () => {
  mock.stop();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
