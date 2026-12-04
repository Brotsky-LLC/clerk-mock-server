import { buildPublishableKey, resolveClerkMockConfig } from "../config";
import { cookieSuffix } from "../fapi/handshake";
import { startClerkMock } from "../server";
import {
  cookieNames,
  createMiddlewareHarness,
  PASSWORD,
} from "./middlewareHarness";

/**
 * `bun src/selfTest/runSelfTest.ts` checks the mock
 * against the real `@clerk/backend` request authentication (what
 * `clerkMiddleware` runs), including the handshake. It prints one JSON line
 * per scenario and exits non-zero when any fails. It runs outside the unit-test
 * preload on purpose: happy-dom's `Request` strips the `Cookie` header.
 */
interface Scenario {
  name: string;
  run: () => Promise<void>;
}

const check = (condition: boolean, message: string) => {
  if (!condition) throw new Error(message);
};

const mock = startClerkMock({ ...resolveClerkMockConfig({}), port: 0 });
const app = createMiddlewareHarness(mock);
let emailCounter = 0;
const newUser = async () => {
  emailCounter += 1;
  const email = `self-test-${emailCounter}@example.com`;
  const user = await app.clerk.users.createUser({
    emailAddress: [email],
    password: "correct horse battery",
  });
  return { user, email };
};

const scenarios: Scenario[] = [
  {
    name: "a first visit goes through the handshake and comes back signed out",
    run: async () => {
      const { first, final, back } = await app.loadPage("/dashboard");
      check(first.status === "handshake", `first visit: ${first.status}`);
      check(
        !!back?.searchParams.get("__clerk_handshake_nonce"),
        "no handshake nonce"
      );
      check(final.status === "signed-out", `after handshake: ${final.status}`);
      const cookies = cookieNames(final.headers);
      check(
        cookies.some((c) => c.startsWith("__clerk_db_jwt=dvb_")),
        "no dev browser cookie"
      );
      check(cookies.includes("__client_uat=0"), "client_uat not cleared");
    },
  },
  {
    name: "a password sign-in is signed in after the handshake",
    run: async () => {
      const { user, email } = await newUser();
      const signIn = await app.signIn(email);
      check(
        signIn.body.response?.status === "complete",
        `sign-in: ${signIn.status}`
      );
      const { final } = await app.loadPage("/dashboard", [
        `__clerk_db_jwt=${signIn.devBrowserToken}`,
        "__client_uat=1",
      ]);
      check(
        final.status === "signed-in",
        `after handshake: ${final.status} ${final.reason}`
      );
      const auth = final.toAuth() as {
        userId?: string;
        sessionId?: string;
      } | null;
      check(auth?.userId === user.id, "wrong user");
      check(auth?.sessionId === signIn.sessionId, "wrong session");
    },
  },
  {
    name: "the session token clerk-js stores is accepted without a handshake",
    run: async () => {
      const { email } = await newUser();
      const signIn = await app.signIn(email);
      const state = await app.authenticate("/dashboard", [
        `__clerk_db_jwt=${signIn.devBrowserToken}`,
        `__client_uat=${Math.floor(Date.now() / 1000) - 1}`,
        `__session=${signIn.sessionToken}`,
      ]);
      check(state.status === "signed-in", `${state.status} ${state.reason}`);
    },
  },
  {
    // clerk-js writes `__session_<suffix>` and `__client_uat_<suffix>`
    // after a sign-in but keeps the dev browser the first handshake gave it.
    // The middleware then reads suffixed cookies only, so that handshake must
    // have set a suffixed dev browser too, or every page is dev-browser-missing.
    name: "a sign-in on the first handshake's dev browser is signed in with clerk-js's suffixed cookies",
    run: async () => {
      const { final } = await app.loadPage("/dashboard");
      const suffix = cookieSuffix(
        buildPublishableKey(mock.config.frontendApiHost)
      );
      const devBrowserCookies = cookieNames(final.headers).filter((c) =>
        c.startsWith("__clerk_db_jwt")
      );
      check(
        devBrowserCookies.some((c) =>
          c.startsWith(`__clerk_db_jwt_${suffix}=dvb_`)
        ),
        `no suffixed dev browser cookie: ${devBrowserCookies.join(", ")}`
      );
      const devBrowserToken =
        devBrowserCookies[0]?.split("=")[1] ?? "missing dev browser";
      const { email } = await newUser();
      const signIn = await app.signIn(email, PASSWORD, devBrowserToken);
      const state = await app.authenticate("/dashboard", [
        ...devBrowserCookies,
        `__client_uat_${suffix}=${Math.floor(Date.now() / 1000) - 1}`,
        `__session_${suffix}=${signIn.sessionToken}`,
      ]);
      check(state.status === "signed-in", `${state.status} ${state.reason}`);
    },
  },
  {
    name: "a wrong password is refused with Clerk's form error",
    run: async () => {
      const { email } = await newUser();
      const signIn = await app.signIn(email, "wrong password");
      check(signIn.status === 422, `status ${signIn.status}`);
      check(
        signIn.body.errors?.[0]?.code === "form_password_incorrect",
        "wrong code"
      );
    },
  },
  {
    name: "a revoked session is signed out at the next handshake",
    run: async () => {
      const { email } = await newUser();
      const signIn = await app.signIn(email);
      await app.clerk.sessions.revokeSession(signIn.sessionId);
      const { final } = await app.loadPage("/dashboard", [
        `__clerk_db_jwt=${signIn.devBrowserToken}`,
        "__client_uat=1",
      ]);
      check(final.status === "signed-out", `after handshake: ${final.status}`);
    },
  },
];

let failed = 0;
for (const scenario of scenarios) {
  try {
    await scenario.run();
    console.log(JSON.stringify({ scenario: scenario.name, ok: true }));
  } catch (error) {
    failed += 1;
    console.log(
      JSON.stringify({
        scenario: scenario.name,
        ok: false,
        error: String(error),
      })
    );
  }
}
mock.stop();
process.exit(failed ? 1 : 0);
