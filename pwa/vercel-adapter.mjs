/**
 * Hosts such as Vercel pass Next.js an adapter that collects the built site
 * while `next build` is still running. This one writes public/sw.js first, then
 * hands over to the host's adapter. next.config.ts uses it only when there is one.
 */
import { rm } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { generateServiceWorker } from "../scripts/generate-sw.mjs";

const require = createRequire(import.meta.url);
const hostPath = require.resolve(process.env.NEXT_ADAPTER_PATH);
const loaded = await import(pathToFileURL(hostPath).href);
const host = loaded.default?.default ?? loaded.default ?? loaded;

/** @type {import("next").NextAdapter} */
const adapter = {
  ...host,
  async onBuildComplete(context) {
    // Never publish a worker left over from another build.
    await rm(path.join(context.projectDir, "public", "sw.js"), { force: true });
    await generateServiceWorker({
      distDir: context.distDir,
      deploymentId: context.config.deploymentId,
    });
    await host.onBuildComplete?.(context);
  },
};

export default adapter;
