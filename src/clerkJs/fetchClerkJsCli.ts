#!/usr/bin/env bun
import { resolve } from "node:path";
import { CLERK_JS_VERSION, fetchClerkJs } from "./fetchClerkJs";

const target = resolve(
  process.argv[2] ?? process.env.CLERK_MOCK_CLERK_JS_CACHE ?? ".clerk-js"
);
const dist = await fetchClerkJs(target);
console.log(`clerk-js ${CLERK_JS_VERSION} ready in ${dist}`);
console.log(`CLERK_MOCK_CLERK_JS_DIR=${dist}`);
