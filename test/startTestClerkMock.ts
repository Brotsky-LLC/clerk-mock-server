import { createClerkClient } from "@clerk/backend";
import {
  buildPublishableKey,
  resolveClerkMockConfig,
} from "../src/config";

const CLI = new URL("../src/cli.ts", import.meta.url)
  .pathname;

/**
 * Starts the mock in its own process and points a real `@clerk/backend` client
 * at it. The unit-test preload replaces `fetch` with happy-dom's, which applies
 * browser rules: it cannot reach a server in the same process, and it drops
 * `Authorization` on cross-origin calls. So the mock runs as a child process
 * and the suite's document sits on the mock's origin while it runs.
 */
export const startTestClerkMock = async () => {
  const port = 4400 + Math.floor(Math.random() * 500);
  const config = { ...resolveClerkMockConfig({}), port };
  const url = `http://127.0.0.1:${port}`;
  const child = Bun.spawn(["bun", CLI], {
    env: { ...process.env, CLERK_MOCK_PORT: String(port) },
    stdout: "ignore",
    stderr: "inherit",
  });
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const ready = await Bun.fetch(`${url}/__mock/health`).then(
      (response) => response.ok,
      () => false
    );
    if (ready) break;
    await Bun.sleep(50);
  }
  const happyDom = (
    globalThis as { happyDOM?: { setURL: (href: string) => void } }
  ).happyDOM;
  const previousHref = globalThis.location?.href ?? "about:blank";
  happyDom?.setURL(url);
  const publishableKey = buildPublishableKey(config.frontendApiHost);
  const clerk = createClerkClient({
    secretKey: config.secretKey,
    publishableKey,
    apiUrl: url,
  });
  const stop = () => {
    child.kill();
    happyDom?.setURL(previousHref);
  };
  return { mock: { url, config, publishableKey, stop }, clerk };
};
