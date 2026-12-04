import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * The clerk-js build the mock serves. It must be a 5.x release, the major
 * `@clerk/nextjs` 6 loads; the integrity is npm's `dist.integrity` for it, so a
 * tampered or swapped tarball is refused.
 */
export const CLERK_JS_VERSION = "5.127.1";
const CLERK_JS_INTEGRITY =
  "sha512-Tw6CrN5efDrlrNjVPCY6gnnj2WJJ9zZrglsmKjhUm8kp6B3Y3jvOh6SqQjHj5FzHX/dtgTKPOYGTXtvDbFPn+Q==";
const TARBALL_URL = `https://registry.npmjs.org/@clerk/clerk-js/-/clerk-js-${CLERK_JS_VERSION}.tgz`;

/**
 * Downloads the pinned clerk-js tarball and unpacks its `dist/` into
 * `<targetDir>/dist`. Returns that directory. Already-present builds are reused.
 * clerk-js is not a package dependency on purpose: its npm install pulls in
 * wallet SDKs and other code the mock never runs; only the browser bundle is
 * needed.
 */
export const fetchClerkJs = async (targetDir: string): Promise<string> => {
  const distDir = join(targetDir, "dist");
  if (existsSync(join(distDir, "clerk.browser.js"))) return distDir;
  const response = await fetch(TARBALL_URL);
  if (!response.ok) {
    throw new Error(
      `clerk-js download failed: ${response.status} ${TARBALL_URL}`
    );
  }
  const tarball = Buffer.from(await response.arrayBuffer());
  const integrity = `sha512-${createHash("sha512").update(tarball).digest("base64")}`;
  if (integrity !== CLERK_JS_INTEGRITY) {
    throw new Error(
      `clerk-js ${CLERK_JS_VERSION} integrity mismatch (${integrity})`
    );
  }
  const workDir = mkdtempSync(join(tmpdir(), "clerk-js-"));
  try {
    const tarPath = join(workDir, "clerk-js.tgz");
    writeFileSync(tarPath, tarball);
    const untar = Bun.spawnSync([
      "tar",
      "-xzf",
      tarPath,
      "-C",
      workDir,
      "package/dist",
    ]);
    if (untar.exitCode !== 0) {
      throw new Error(`tar failed: ${untar.stderr.toString()}`);
    }
    mkdirSync(targetDir, { recursive: true });
    rmSync(distDir, { recursive: true, force: true });
    renameSync(join(workDir, "package", "dist"), distDir);
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
  return distDir;
};
