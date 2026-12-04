import { chromium } from "playwright";
import { resolveClerkMockConfig } from "../config";
import { startClerkMock } from "../server";

/**
 * `bun run smoke` signs in through the real clerk-js
 * sign-in UI against the mock, the way the app is wired: clerk-js loads from
 * the mock behind a same-origin `/__clerk` proxy. Needs
 * `CLERK_MOCK_CLERK_JS_DIR` (see `fetch-clerk-js`) and a Playwright Chromium.
 */
const PASSWORD = "correct horse battery";
const EMAIL = "smoke.user@example.com";

const mock = startClerkMock({
  ...resolveClerkMockConfig(process.env),
  port: 0,
});
if (!mock.config.clerkJsDir) {
  console.error("Set CLERK_MOCK_CLERK_JS_DIR first (run fetch-clerk-js).");
  process.exit(2);
}

const page = (publishableKey: string) => `<!doctype html>
<html><body>
<div id="state">loading</div><div id="sign-in"></div>
<script
  data-clerk-publishable-key="${publishableKey}"
  data-clerk-proxy-url="/__clerk"
  src="/__clerk/npm/@clerk/clerk-js@5/dist/clerk.browser.js"
  crossorigin="anonymous"></script>
<script>
  window.addEventListener("load", async () => {
    await window.Clerk.load();
    const show = () => {
      document.getElementById("state").textContent = window.Clerk.user
        ? "signed-in:" + window.Clerk.user.primaryEmailAddress.emailAddress
        : "signed-out";
    };
    window.Clerk.addListener(show);
    show();
    if (!window.Clerk.user) window.Clerk.mountSignIn(document.getElementById("sign-in"));
  });
</script>
</body></html>`;

/** The app's side: the page, plus `/__clerk/*` forwarded to the mock. */
const app = Bun.serve({
  port: 0,
  hostname: "localhost",
  fetch: (request) => {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/__clerk/")) {
      const target = `${mock.url}${url.pathname.slice("/__clerk".length)}${url.search}`;
      return fetch(new Request(target, request), { redirect: "manual" });
    }
    return new Response(page(mock.publishableKey), {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  },
});

let exitCode = 0;
// CHROMIUM_PATH points at a preinstalled browser when Playwright's own is absent.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
});
try {
  const response = await fetch(`${mock.url}/v1/users`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${mock.config.secretKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ email_address: [EMAIL], password: PASSWORD }),
  });
  if (!response.ok) throw new Error(`createUser answered ${response.status}`);

  const tab = await browser.newPage();
  tab.on("pageerror", (error) => console.error("page error:", error.message));
  await tab.goto(`http://localhost:${app.port}/`);
  await tab.waitForSelector("#identifier-field", { timeout: 20_000 });
  await tab.fill("#identifier-field", EMAIL);
  await tab.click(".cl-formButtonPrimary");
  await tab.waitForSelector("#password-field", { timeout: 10_000 });
  await tab.fill("#password-field", PASSWORD);
  await tab.click(".cl-formButtonPrimary");
  await tab.waitForFunction(
    (email) =>
      document.getElementById("state")?.textContent === `signed-in:${email}`,
    EMAIL,
    { timeout: 10_000 }
  );
  await tab.reload();
  await tab.waitForFunction(
    (email) =>
      document.getElementById("state")?.textContent === `signed-in:${email}`,
    EMAIL,
    { timeout: 20_000 }
  );
  console.log(JSON.stringify({ smoke: "clerk-js password sign-in", ok: true }));
} catch (error) {
  exitCode = 1;
  console.log(
    JSON.stringify({
      smoke: "clerk-js password sign-in",
      ok: false,
      error: String(error),
    })
  );
} finally {
  await browser.close();
  app.stop(true);
  mock.stop();
}
process.exit(exitCode);
