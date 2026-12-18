// NVDA/Guidepup walk harness config. Deliberately separate from
// playwright.config.ts so CI never picks up sr-nvda/: these tests need a
// logged-in Windows desktop with NVDA installed and a headed browser.

import { screenReaderConfig } from "@guidepup/playwright";
import { defineConfig, devices } from "@playwright/test";

const baseURL =
  process.env.SR_BASE_URL ?? "https://main--neophylo.netlify.app";
const viewport = { width: 1920, height: 1080 };

// Playwright has no disabled-project concept. Firefox is therefore the only
// project in a plain invocation (and `--list` shows the required 16 walks);
// selecting `--project chromium` explicitly adds that project before
// Playwright validates the selection. Workers reload this config without the
// original CLI flags, so they must see every selectable project too.
function selectsProject(name: string): boolean {
  const args = process.argv;
  return args.some(
    (arg, i) =>
      arg === `--project=${name}` ||
      (arg === "--project" && args[i + 1] === name),
  );
}

function isWorkerProcess(): boolean {
  return process.argv.some((arg) => arg.includes("workerProcessEntry"));
}

const includeChromium = selectsProject("chromium") || isWorkerProcess();

const firefox = {
  name: "firefox",
  use: { ...devices["Desktop Firefox"], headless: false, viewport },
};
const chromium = {
  name: "chromium",
  use: { ...devices["Desktop Chrome"], headless: false, viewport },
};

export default defineConfig({
  ...screenReaderConfig,
  testDir: "sr-nvda",
  testMatch: "**/*.nvda.ts",
  globalSetup: "./sr-nvda/global-setup.ts",
  workers: 1,
  retries: 0,
  timeout: 600_000,
  reporter: [
    ["list"],
    ["json", { outputFile: "sr-nvda/out/playwright-results.json" }],
  ],
  outputDir: "sr-nvda/out/test-results",
  use: {
    ...screenReaderConfig.use,
    baseURL,
    headless: false,
    viewport,
    trace: "retain-on-failure",
    // Match the CI walks: the script starts on the app's ordinary UI, not on
    // the one-time first-visit tour.
    storageState: {
      cookies: [],
      origins: [
        {
          origin: new URL(baseURL).origin,
          localStorage: [{ name: "neophylo.tourSeen", value: "1" }],
        },
      ],
    },
  },
  projects: [firefox, ...(includeChromium ? [chromium] : [])],
});
