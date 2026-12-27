import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

const chromePath = process.env.PLAYWRIGHT_CHROME_PATH ?? "/usr/bin/google-chrome";
const useSystemChrome = existsSync(chromePath);

export default defineConfig({
  testDir: "./e2e",
  outputDir: "/tmp/orbit-plan-pw-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: {
    timeout: 12_000,
  },
  reporter: [["list"]],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    viewport: { width: 1440, height: 900 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    ...(useSystemChrome
      ? {
          launchOptions: {
            executablePath: chromePath,
            args: ["--no-sandbox", "--disable-dev-shm-usage"],
          },
        }
      : {}),
  },
  webServer: {
    command:
      "bash -c 'set -a && [ -f .env ] && source .env; set +a; export ALLOW_LOCAL_WEBHOOKS=0; export NEXT_PUBLIC_APP_URL=http://127.0.0.1:3000; exec npx next start -H 127.0.0.1 -p 3000'",
    url: "http://127.0.0.1:3000/api/health",
    reuseExistingServer: true,
    timeout: 90_000,
  },
});
