// Browser tests (issue #92): npm run test:e2e
// They start their own SuperSuit server on a throwaway data folder (start-server.js) and need no AI model:
// the chat tests answer the model's requests in the browser with a scripted fake (helpers.js).
const { defineConfig } = require("@playwright/test");

const PORT = Number(process.env.E2E_PORT) || 8799;

module.exports = defineConfig({
  testDir: __dirname,
  testMatch: "*.spec.js",
  outputDir: "../../test-results",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  // One server and one account per test; the tests are long walkthroughs, so run them one file at a time
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "../../playwright-report" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1400, height: 1000 },
    trace: "retain-on-failure",
  },
  webServer: {
    command: `node "${__dirname}/start-server.js"`,
    url: `http://127.0.0.1:${PORT}/login.html`,
    env: { E2E_PORT: String(PORT), OPENCASE_PUSH_TEST: "1" },
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
