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

/** Next.js keeps rendered pages in another folder when a host adapts the build. */
async function findPageFiles(distDir) {
  const files = new Map();
  for (const folder of ["app", "route-cache/APP_PAGE"]) {
    const dir = path.join(distDir, "server", folder);
    if (!existsSync(dir)) continue;
    for (const file of await listFiles(dir)) {
      const name = file.replace(/^[0-9a-f]{64}\/\$\//, "");
      if (/\.(meta|html)$/.test(name)) files.set(name, path.join(dir, file));
    }
  }
  return files;
}

async function readRoutes(distDir, pageFiles) {
  const { routes } = JSON.parse(
    await readFile(path.join(distDir, "prerender-manifest.json"), "utf8"),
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
    const file = pageFiles.get(`${pageName(route)}.meta`);
    if (!file) throw new Error(`The build has no files for ${route}`);
    const meta = JSON.parse(await readFile(file, "utf8"));
    included.push({ path: route, segments: meta.segmentPaths ?? [] });
  }
  if (!included.some(({ path }) => path === "/")) {
    throw new Error("The start page / is not static, so it cannot open offline");
  }
  return included;
}

const pageName = (route) => (route === "/" ? "index" : route.slice(1));

/**
 * The worker refuses pages that do not contain this. Pages carry the
 * deployment's ID where the host provides one, and the build's ID otherwise.
 */
async function readVersion(distDir, deploymentId, routes, pageFiles) {
  const buildId = await readFile(path.join(distDir, "BUILD_ID"), "utf8");
  const pages = await Promise.all(
    routes.map(({ path }) =>
      readFile(pageFiles.get(`${pageName(path)}.html`), "utf8"),
    ),
  );
  const version = [deploymentId, buildId.trim()].find(
    (id) => id && pages.every((html) => html.includes(id)),
  );
  if (!version) throw new Error("The pages do not say which build they are from");
  return version;
}

export async function generateServiceWorker({
  distDir = fromRoot(".next"),
  deploymentId = process.env.NEXT_DEPLOYMENT_ID,
} = {}) {
  const pageFiles = await findPageFiles(distDir);
  const routes = await readRoutes(distDir, pageFiles);
  const version = await readVersion(distDir, deploymentId, routes, pageFiles);
  const assets = (await listFiles(path.join(distDir, "static"))).map(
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
}

// `npm run build` runs this file. On Vercel, pwa/vercel-adapter.mjs has already
// written the worker by then, because the site's files are collected earlier.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.env.NEXT_ADAPTER_PATH) {
    if (!existsSync(output)) throw new Error("public/sw.js was not written");
  } else {
    await generateServiceWorker();
  }
}
