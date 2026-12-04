import type { ClerkMockConfig } from "./config";
import { type SigningKey, signJwt } from "./keys";
import type { MockSession } from "./types";

/**
 * Mints the short-lived session JWT clerk-js stores in `__session`. The claims
 * are the ones `@clerk/backend` checks (`iss` must be this instance's Frontend
 * API, `sub`, `sid`, `exp`/`nbf`/`iat`), plus `fva` for step-up checks and `v`
 * for the v2 claim shape.
 */
export const mintSessionToken = ({
  config,
  key,
  session,
  origin,
  ttlSeconds = config.sessionTokenTtlSeconds,
}: {
  config: ClerkMockConfig;
  key: SigningKey;
  session: MockSession;
  /** The app origin the token is for (`azp`); omitted when unknown. */
  origin?: string | null;
  ttlSeconds?: number;
}): string => {
  const now = Math.floor(Date.now() / 1000);
  const minutesSinceSignIn = Math.floor(
    (Date.now() - session.createdAt) / 60_000
  );
  return signJwt(key, {
    ...(origin ? { azp: origin } : {}),
    iss: `https://${config.frontendApiHost}`,
    sub: session.userId,
    sid: session.id,
    sts: "active",
    v: 2,
    fva: [minutesSinceSignIn, -1],
    iat: now,
    nbf: now - 5,
    exp: now + ttlSeconds,
  });
};
