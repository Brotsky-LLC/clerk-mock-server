import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { clerkError, type MockContext, type Route, route } from "../http";

const CONTENT_TYPES: Record<string, string> = {
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".map": "application/json",
};

/**
 * Serves clerk-js the way Clerk's CDN does
 * (`/npm/@clerk/clerk-js@<version>/dist/<file>`), from the directory
 * `fetchClerkJs.ts` unpacked. The requested version is ignored: there is one
 * pinned build. Its lazy chunks load from the same folder, so the whole of
 * `dist/` is reachable.
 */
const serveFile = (context: MockContext, [file]: string[]): Response => {
  const dir = context.config.clerkJsDir;
  if (!dir) {
    return clerkError(
      404,
      "clerk_js_not_configured",
      "Set CLERK_MOCK_CLERK_JS_DIR (run `bun run fetch-clerk-js`)."
    );
  }
  // basename() keeps the request inside the directory.
  const path = join(dir, basename(file));
  if (!existsSync(path))
    return clerkError(404, "not_found", `${file} not found`);
  const extension = path.slice(path.lastIndexOf("."));
  return new Response(readFileSync(path), {
    headers: {
      "content-type": CONTENT_TYPES[extension] ?? "application/octet-stream",
      "cache-control": "public, max-age=3600",
      "access-control-allow-origin": "*",
    },
  });
};

export const clerkJsRoutes: Route[] = [
  route(
    "GET",
    "/npm/@clerk/clerk-js@:version/dist/:file",
    (context, [, file]) => serveFile(context, [file ?? ""])
  ),
];
