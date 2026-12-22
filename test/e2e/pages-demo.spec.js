// The GitHub Pages demo ("dev tools/build-pages.js"): static files under /<repo>/demo/, no server behind them.
const { test, expect } = require("@playwright/test");
const { routeExternal, collectErrors } = require("./helpers");
const { execFileSync } = require("child_process");
const http = require("http");
const fs = require("fs");
const os = require("os");
const path = require("path");

const TYPES = { ".html": "text/html", ".js": "application/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json" };
let server, base, apiCalls = [];

test.beforeAll(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pages-"));
  const site = path.join(dir, "SuperSuit");
  execFileSync(process.execPath, [path.join(__dirname, "..", "..", "dev tools", "build-pages.js"), site]);
  server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split("?")[0]);
    if (url.startsWith("/api/") || url.startsWith("/SuperSuit/demo/api/")) apiCalls.push(url);
    let file = url.startsWith("/SuperSuit/") ? path.join(dir, url) : null;
    if (file && fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!file || !file.startsWith(dir) || !fs.existsSync(file)) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
test.afterAll(() => server && server.close());

test("the Pages demo opens a fictional case with no server", async ({ browser }) => {
  const context = await browser.newContext();
  await routeExternal(context);
  const page = await context.newPage();
  const errors = [];
  collectErrors(page, errors);
  // The landing page first: no sign-in or hosted plans (there is no server), its pictures and demo cases load
  await page.goto(`${base}/SuperSuit/`);
  await expect(page.locator("h1")).toHaveText("Your whole lawsuit in one place.");
  await expect(page.locator('a[href*="login"], #plans')).toHaveCount(0);
  await expect(page.locator(".demo-case")).toHaveCount(await page.evaluate(() => DEMO_CASE_LIST.length));
  await expect(page.locator(".demo-case").first()).toHaveAttribute("href", /^demo\/\?case=\w+/);
  expect(await page.evaluate(async () => { for (const i of document.images) { i.loading = "eager"; await i.decode().catch(() => {}); } return [...document.images].filter(i => !i.naturalWidth).length; })).toBe(0);
  await page.getByRole("link", { name: "Try the demo, no account needed" }).click();
  await expect(page).toHaveURL(/\/SuperSuit\/demo\/$/);
  await expect(page.locator("#demoBanner")).toBeVisible();
  await expect(page.locator("#demoBanner a")).toHaveAttribute("href", /github\.com\/swantech-stephen\/SuperSuit/);
  expect(await page.evaluate(() => [window.IS_DEMO, window.STATIC_DEMO, typeof caseData.caseInfo])).toEqual([true, true, "object"]);
  // The first fictional case's chronology is on the page
  const first = await page.evaluate(() => (Object.values(DEMO_CASES)[0].data.timeline[0].event || "").slice(0, 40));
  expect(first).not.toBe("");
  await expect(page.getByText(first).first()).toBeAttached();
  if (process.env.PAGES_SHOT) await page.screenshot({ path: process.env.PAGES_SHOT });
  expect(apiCalls).toEqual([]);
  expect(errors.filter(e => !/404|Failed to load resource/.test(e))).toEqual([]);
  await context.close();
});
