// The demo sweep (#1369): "dev tools/demo-sweep.js" presses every menu item of the published demo and exits 1 on a
// script error, a console error or a failed request. Run here on the first lawsuit and on the farm's records, so a
// window that breaks on open is caught before the demo is published.
const { test, expect } = require("@playwright/test");
const { execFileSync, spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const tools = path.join(__dirname, "..", "..", "dev tools");
let site;

test.beforeAll(() => {
  site = fs.mkdtempSync(path.join(os.tmpdir(), "sweep-"));
  execFileSync(process.execPath, [path.join(tools, "build-pages.js"), site], { env: { ...process.env, OPENCASE_BUNDLE: "1" } });
});

for (const [name, key, offset] of [["the first lawsuit", "", 0], ["the farm's records", "farm", 1]]) {
  test(`every menu item opens without a script error on ${name}`, async () => {
    test.setTimeout(300000);
    const log = path.join(site, `sweep-${key || "default"}.log`);
    // A port of its own beside the test server's, so the two cases can run at once
    const port = String(20000 + (Number(process.env.E2E_PORT || 4173) % 20000) + offset + 7);
    const run = spawnSync(process.execPath, [path.join(tools, "demo-sweep.js"), site, log, port], { env: { ...process.env, SWEEP_CASE: key }, encoding: "utf8", timeout: 280000 });
    const out = `${run.stdout}\n${run.stderr}`.replace(/\x1b\[[0-9;]*m/g, ""); // the runner turns colours on
    expect(out, "the sweep found the menu").toMatch(/shown \d{3}/);
    expect(run.status, out.slice(-3000)).toBe(0);
  });
}
