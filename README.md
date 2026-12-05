# Clerk Mock Server for local end-to-end tests

Clerk Mock Server (`@brotskyllc/clerk-mock-server`) emulates the Clerk frontend and backend routes used by supported Next.js sign-in flows so you can run end-to-end tests against a local server.

[npm package](https://www.npmjs.com/package/@brotskyllc/clerk-mock-server) · [License](./LICENSE)

<p>
  <a href="https://www.prlane.com/"><img src="https://www.prlane.com/brand/prlane/prlane-symbol-dark.png" alt="" height="24" align="absmiddle"> Proudly uses PRLane</a>
  &nbsp;·&nbsp;
  <a href="https://www.brotskydesigns.com/"><img src="https://www.brotskydesigns.com/apple-touch-icon.png" alt="" height="24" align="absmiddle"> By Brotsky, LLC</a>
</p>

> Not affiliated with or endorsed by Clerk. It emulates the sign-in routes
> used by Next.js apps with `@clerk/nextjs` 6 and Clerk JS 5. The backend
> integration tests use `@clerk/backend` 2.
>
> Use the mock in local development and isolated tests with synthetic users
> and credentials. Keep its server off public networks.

It answers both halves of Clerk:

- **Backend API** (`/v1/users`, `/v1/sessions`, `/v1/email_addresses`,
  `/v1/jwks`, `/v1/testing_tokens`, ...), the calls `@clerk/backend` makes from
  your test seed and server code. Every call must send
  `Authorization: Bearer <secret key>`.
- **Frontend API** (`/v1/environment`, `/v1/client`, `/v1/client/sign_ins`,
  `/v1/client/sign_ups`, `/v1/dev_browser`, the handshake), the calls the real
  clerk-js makes in the browser. It can also serve clerk-js itself.

Session tokens are RS256 JWTs signed by a key made at start-up and published at
`/v1/jwks`, so `clerkMiddleware`, `auth()` and `verifyToken` check them exactly
as they check real ones.

## Used by

<p>
  <a href="https://www.myguardforce.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://www.myguardforce.com/myguardforce-logo-dark.svg"><img src="https://www.myguardforce.com/myguardforce-logo.png" alt="" height="24" align="absmiddle"></picture> MyGuardForce</a>
</p>

MyGuardForce uses the original Clerk mock in its end-to-end tests.

## Run it

Requires [Bun](https://bun.sh) 1.2 or later.

From npm:

```bash
bun add -d @brotskyllc/clerk-mock-server
bunx clerk-mock-fetch-clerk-js          # once: download the pinned clerk-js build
CLERK_MOCK_CLERK_JS_DIR=.clerk-js/dist bunx clerk-mock-server
```

Or import it in a test setup: `import { startClerkMock, resolveClerkMockConfig } from "@brotskyllc/clerk-mock-server"`.

From a clone:

```bash
bun install
# once: download the pinned clerk-js build (checked against its npm integrity hash)
bun run fetch-clerk-js
CLERK_MOCK_CLERK_JS_DIR=.clerk-js/dist bun run start
```

`start` prints the environment your app needs:

| Variable | Value | Why |
| --- | --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_test_...` | Encodes the mock's Frontend API host. |
| `CLERK_SECRET_KEY` | `sk_test_clerk_mock` by default | Match `CLERK_MOCK_SECRET_KEY` if you supply a custom test token. |
| `CLERK_API_URL` | `http://127.0.0.1:4010` | Backend API base URL for `@clerk/nextjs`. |
| `NEXT_PUBLIC_CLERK_PROXY_URL` | `/__clerk` | clerk-js and the handshake reach the Frontend API through your app. |
| `NEXT_PUBLIC_CLERK_JS_URL` | `/__clerk/npm/@clerk/clerk-js@5/dist/clerk.browser.js` | Loads clerk-js from the mock instead of Clerk's CDN. |

## Wiring a Next.js app

1. Rewrite `/__clerk/*` to the mock, only when a test variable is set, so
   deployed builds never carry the rewrite:

   ```js
   // next.config.js
   async rewrites() {
     return process.env.CLERK_MOCK_URL
       ? [{ source: "/__clerk/:path*", destination: `${process.env.CLERK_MOCK_URL}/:path*` }]
       : [];
   }
   ```

2. Leave `/__clerk` out of your Clerk middleware matcher, so the proxied
   Frontend API calls are not themselves authenticated.
3. Pass `apiUrl: process.env.CLERK_API_URL` to every `createClerkClient` you
   call directly. `@clerk/backend` does not read that variable by itself (only
   `@clerk/nextjs` does).

With none of these variables set, nothing changes: the app talks to Clerk.

## Configuration

| Variable | Default |
| --- | --- |
| `CLERK_MOCK_PORT` | `4010` |
| `CLERK_MOCK_HOST` | `127.0.0.1` |
| `CLERK_MOCK_FRONTEND_API_HOST` | `clerk-mock.clerk.accounts.dev` |
| `CLERK_MOCK_SECRET_KEY` | `sk_test_clerk_mock` |
| `CLERK_MOCK_SESSION_TTL_SECONDS` | `60` |
| `CLERK_MOCK_STATE_FILE` | unset (users are kept in memory) |
| `CLERK_MOCK_CLERK_JS_DIR` | unset (clerk-js is not served) |

The Frontend API host has to end in `.accounts.dev`: clerk-js only sets up a
development browser for hosts with one of Clerk's development suffixes. Nothing
ever connects to that host; it only names the instance inside the keys and the
token issuer.

A user's id is derived from its email address, so separate mock processes (for
example one per CI shard) agree on the id a seeded database stored.

## What it does not do

- OAuth / SSO, email codes, organizations and webhooks. Users are created
  through the Backend API and sign in with a password or a sign-in token
  (`ticket`). Email and password sign-up completes at once, with no
  verification. Phone numbers verify with the code `424242`.
- Persist sessions across restarts; only users are written to the state file.

## Checks

```bash
bun test                 # Backend API, sign-up, phone numbers and the handshake, through @clerk/backend
bun run self-test        # the handshake scenarios on their own
CLERK_MOCK_CLERK_JS_DIR=.clerk-js/dist CHROMIUM_PATH=... bun run smoke   # real clerk-js sign-in UI in Chromium
```

## Frequently asked questions

### Is a hosted Clerk instance required for these tests?

The supported sign-in flows run locally with synthetic users. Use the real Clerk SDK in your app and point it to the mock in your test environment. Test Clerk-specific features outside the mock against a Clerk instance.

## Credits

The route list was checked against
[clerk-emulator](https://www.npmjs.com/package/clerk-emulator) (Apache-2.0),
read as a reference only. No code is copied from it.

## License

MIT © Brotsky, LLC
