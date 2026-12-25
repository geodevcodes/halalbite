import path from "node:path";
import { defineConfig } from "@playwright/test";

// Service workers need a production build, and the tests use the real backend
// with an empty local database. Run `npm run build` in both projects first.
const serverDir = path.resolve(
  process.env.HALALBITE_SERVER_DIR ?? "../halalbite-server",
);

export default defineConfig({
  testDir: "./tests",
  // Installed Chrome sometimes hangs while starting. A test that needs its
  // second try is reported as "flaky", not as passed.
  retries: 1,
  timeout: 45_000,
  fullyParallel: true,
  workers: 4,
  reporter: "list",
  use: {
    channel: "chrome",
    viewport: { width: 1440, height: 900 },
  },
  webServer: [
    {
      command: "npx next start -p 3210",
      // The customer menu is loaded by the site's own server.
      env: { API_ORIGIN: "http://localhost:8090" },
      url: "http://localhost:3210",
      reuseExistingServer: false,
    },
    {
      command: "node scripts/dev-local.mjs --ephemeral",
      cwd: serverDir,
      env: { PORT: "8090" },
      url: "http://localhost:8090/api/v1/health",
      reuseExistingServer: false,
      gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    },
  ],
});
