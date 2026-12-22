/**
 * Writes public/sw.js, the offline app shell. Runs after `next build`.
 */
import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const fromRoot = (...parts) => path.join(root, ...parts);
const output = fromRoot("public", "sw.js");

const PLACEHOLDER = "self.__SHELL_MANIFEST__";
const FALLBACK = "/offline.html";

async function listFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) =>
      path
        .relative(dir, path.join(entry.parentPath, entry.name))
        .split(path.sep)
        .join("/"),
    )
    .sort();
}

async function readRoutes() {
  const { routes } = JSON.parse(
    await readFile(fromRoot(".next", "prerender-manifest.json"), "utf8"),
  );
  const included = [];
  for (const [route, info] of Object.entries(routes)) {
    if (info.routeType !== "page" || route.startsWith("/_")) continue;
    // "static" means the server adds nothing per request, so the page is the
    // same for every user and safe to store. Browser-only parts are fine.
    if (info.compute !== "static") {
      console.warn(`  skipped ${route}: rendered per request, needs a connection`);
      continue;
    }
    const name = route === "/" ? "index" : route.slice(1);
    const meta = JSON.parse(
      await readFile(fromRoot(".next", "server", "app", `${name}.meta`), "utf8"),
    );
    included.push({ path: route, segments: meta.segmentPaths ?? [] });
  }
  if (!included.some(({ path }) => path === "/")) {
    throw new Error("The start page / is not static, so it cannot open offline");
  }
  return included;
}

const version = (await readFile(fromRoot(".next", "BUILD_ID"), "utf8")).trim();
const routes = await readRoutes();
const assets = (await listFiles(fromRoot(".next", "static"))).map(
  (file) => `/_next/static/${file}`,
);
const icons = (await listFiles(fromRoot("public", "icons"))).map(
  (file) => `/icons/${file}`,
);
const files = ["/manifest.webmanifest", "/favicon.ico", ...icons];
if (!existsSync(fromRoot("public", FALLBACK))) {
  throw new Error(`public${FALLBACK} is missing`);
}

const template = await readFile(fromRoot("pwa", "service-worker.js"), "utf8");
if (template.split(PLACEHOLDER).length !== 2) {
  throw new Error(`Expected ${PLACEHOLDER} exactly once in the template`);
}
const manifest = { version, routes, assets, files, fallback: FALLBACK };
await writeFile(
  output,
  template.replace(PLACEHOLDER, () => JSON.stringify(manifest)),
);
console.log(
  `✓ Service worker for build ${version}: ${routes.length} pages, ${assets.length + files.length + 1} files`,
);
