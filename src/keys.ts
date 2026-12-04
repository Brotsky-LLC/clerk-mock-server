import {
  createSign,
  generateKeyPairSync,
  type KeyObject,
  randomBytes,
} from "node:crypto";

/** The instance's signing key, as Clerk exposes it on `/v1/jwks`. */
export interface SigningKey {
  kid: string;
  privateKey: KeyObject;
  /** Public key as a JWK with `kid`, `alg` and `use` filled in. */
  jwk: Record<string, string>;
  /** Public key as PEM, usable as `CLERK_JWT_KEY` for networkless verification. */
  publicPem: string;
}

const base64Url = (input: Buffer | string): string =>
  Buffer.from(input).toString("base64url");

/** A fresh RS256 key. Tokens from a previous run fail verification, as with a rotated key. */
export const createSigningKey = (): SigningKey => {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const kid = `ins_mock_${randomBytes(6).toString("hex")}`;
  const exported = publicKey.export({ format: "jwk" }) as Record<
    string,
    string
  >;
  return {
    kid,
    privateKey,
    jwk: { ...exported, kid, alg: "RS256", use: "sig" },
    publicPem: publicKey.export({ format: "pem", type: "spki" }).toString(),
  };
};

/** Signs `payload` as a compact RS256 JWT with the key's `kid`. */
export const signJwt = (
  key: SigningKey,
  payload: Record<string, unknown>
): string => {
  const header = base64Url(
    JSON.stringify({ alg: "RS256", kid: key.kid, typ: "JWT" })
  );
  const body = base64Url(JSON.stringify(payload));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${body}`);
  return `${header}.${body}.${base64Url(signer.sign(key.privateKey))}`;
};

/** Reads a JWT's payload without checking it (the mock only reads its own tokens). */
export const decodeJwtPayload = (
  token: string
): Record<string, unknown> | null => {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    return null;
  }
};
