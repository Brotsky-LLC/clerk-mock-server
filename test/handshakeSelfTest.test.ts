import { describe, expect, test } from "bun:test";

const SELF_TEST = new URL(
  "../src/selfTest/runSelfTest.ts",
  import.meta.url
).pathname;

interface ScenarioResult {
  scenario: string;
  ok: boolean;
  error?: string;
}

/**
 * The handshake scenarios run in their own process: the unit-test preload's
 * happy-dom `Request` strips the `Cookie` header they depend on.
 */
describe("mock Clerk handshake through @clerk/backend request authentication", () => {
  test(
    "signs in, keeps the session and signs out a revoked one",
    async () => {
      const child = Bun.spawn(["bun", SELF_TEST], {
        stdout: "pipe",
        stderr: "pipe",
      });
      const [stdout, stderr, exitCode] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      const results = stdout
        .split("\n")
        .filter((line) => line.startsWith("{"))
        .map((line) => JSON.parse(line) as ScenarioResult);
      expect({
        stderr: exitCode === 0 ? "" : stderr,
        failed: results.filter((r) => !r.ok),
      }).toEqual({ stderr: "", failed: [] });
      expect(results.length).toBe(6);
      expect(exitCode).toBe(0);
    },
    { timeout: 30_000 }
  );
});
