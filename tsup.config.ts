import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts","src/cli.ts","src/clerkJs/fetchClerkJsCli.ts"],
  format: ["esm"],
  dts: true,
  target: "es2022",
  sourcemap: true,
  splitting: true,
});
