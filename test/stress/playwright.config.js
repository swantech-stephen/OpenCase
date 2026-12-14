// The very large case benchmark: E2E_PORT=9600 npx playwright test -c test/stress
const base = require("../e2e/playwright.config.js");
module.exports = { ...base, testDir: __dirname, testMatch: "*.stress.js", timeout: 900_000, retries: 0, reporter: "list" };
