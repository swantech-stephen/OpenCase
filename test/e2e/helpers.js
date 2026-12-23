// Shared setup for the browser tests.
//
// `page` comes signed in as a new account (one per test), with every page error and console error collected;
// a test fails if any were logged. Requests to other hosts are blocked, apart from the CDN libraries the
// app loads. With E2E_LIB_DIR=<folder holding node_modules> those libraries come from local npm copies
// instead, for machines without internet access.
const fs = require("fs");
const path = require("path");
const { test: base, expect } = require("@playwright/test");

const CDN_HOSTS = /^https:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net)\//;
// URL ending -> file under <E2E_LIB_DIR>/node_modules
const LOCAL_LIBS = {
  "pdf.min.js": "pdfjs-dist/build/pdf.min.js",
  "pdf.worker.min.js": "pdfjs-dist/build/pdf.worker.min.js",
  "mammoth.browser.min.js": "mammoth/mammoth.browser.min.js",
  "idb-keyval/6.3.0/umd.js": "idb-keyval/dist/umd.js",
  "fflate@0.8.2/umd/index.js": "fflate/umd/index.js",
  "exifr@7.1.3/dist/full.umd.js": "exifr/dist/full.umd.js",
  "pdf-lib@1.17.1/dist/pdf-lib.min.js": "pdf-lib/dist/pdf-lib.min.js",
  "qrcode-generator@1.4.4/qrcode.js": "qrcode-generator/qrcode.js",
  "leaflet@1.9.4/dist/leaflet.js": "leaflet/dist/leaflet.js",
  "leaflet@1.9.4/dist/leaflet.css": "leaflet/dist/leaflet.css",
};
// Folders served whole (tesseract.js loads its worker, core and language data from these)
const LOCAL_DIRS = {
  "tesseract.js@7.0.0/dist/": "tesseract.js/dist/",
  "tesseract.js-core@7.0.0/": "tesseract.js-core/",
  "@tesseract.js-data/eng@1.0.0/4.0.0_best_int/": "@tesseract.js-data/eng/4.0.0_best_int/"
};
const TYPES = { ".js": "application/javascript", ".wasm": "application/wasm", ".gz": "application/gzip" };
const PASSWORD = "e2e-password-123";
// Errors that say nothing about the app: blocked or missing network resources
const IGNORED_CONSOLE = /Failed to load resource|net::ERR_/;

async function routeExternal(context) {
  const libDir = process.env.E2E_LIB_DIR && path.resolve(process.env.E2E_LIB_DIR, "node_modules");
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, async route => {
    const url = route.request().url();
    if (libDir) {
      const hit = Object.keys(LOCAL_LIBS).find(end => url.endsWith(end));
      if (hit) return route.fulfill({ status: 200, contentType: hit.endsWith(".css") ? "text/css" : "application/javascript", body: fs.readFileSync(path.join(libDir, LOCAL_LIBS[hit])) });
      const dir = Object.keys(LOCAL_DIRS).find(d => url.includes(d));
      if (dir) {
        const file = path.join(libDir, LOCAL_DIRS[dir], url.split(dir)[1].split("?")[0]);
        if (fs.existsSync(file)) return route.fulfill({ status: 200, contentType: TYPES[path.extname(file)] || "application/octet-stream", body: fs.readFileSync(file) });
      }
    } else if (CDN_HOSTS.test(url)) {
      return route.continue();
    }
    return route.abort();
  });
}

function collectErrors(page, errors, label = "") {
  page.on("pageerror", e => errors.push(`${label}pageerror: ${e.message}`));
  page.on("console", m => { if (m.type() === "error" && !IGNORED_CONSOLE.test(m.text())) errors.push(`${label}console: ${m.text()}`); });
  page.on("dialog", d => d.accept());
}

const post = (page, url, body) => page.evaluate(async ({ url, body }) => {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}, { url, body });

// The first account on a server is an approved admin; later ones wait for an admin to approve them
async function signInAdmin(page) {
  await page.goto("/login.html");
  const account = { email: "e2e-admin@example.test", password: PASSWORD };
  const registered = await post(page, "/api/auth/register", account);
  if (registered.status !== 200) expect((await post(page, "/api/auth/login", account)).status, "admin sign-in").toBe(200);
}

async function createUser(adminPage, email) {
  expect((await post(adminPage, "/api/auth/register", { email, password: PASSWORD })).status, `registering ${email}`).toBe(200);
  const users = await adminPage.evaluate(async () => (await (await fetch("/api/admin/users")).json()).users);
  const user = users.find(u => u.email === email);
  expect((await post(adminPage, "/api/admin/approve", { userId: user.id })).status, `approving ${email}`).toBe(200);
}

async function signIn(page, email) {
  await page.goto("/login.html");
  expect((await post(page, "/api/auth/login", { email, password: PASSWORD })).status, `signing in as ${email}`).toBe(200);
}

const test = base.extend({
  admin: [async ({ browser }, use) => {
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    const page = await context.newPage();
    await signInAdmin(page);
    await use(page);
    await context.close();
  }, { scope: "worker" }],
  errors: async ({}, use) => { await use([]); },
  // Sample cases keep the dates they were written with (the app moves them up to today, which tests can't check against)
  // E2E_CLOCK="2026-12-31T23:40:00" runs every test with the browser's clock fixed at that local time (timers keep
  // running), to find tests that only pass at some hours or dates (#1394). A test that sets its own time still does.
  context: async ({ context }, use) => {
    await routeExternal(context);
    await context.addInitScript(() => { window.DEMO_FIXED_DATES = true; });
    if (process.env.E2E_CLOCK) await context.clock.setFixedTime(new Date(process.env.E2E_CLOCK));
    await use(context);
  },
  page: async ({ page, errors, admin }, use, testInfo) => {
    collectErrors(page, errors);
    const email = `e2e-${testInfo.workerIndex}-${Date.now()}@example.test`;
    await createUser(admin, email);
    await signIn(page, email);
    await use(page);
    expect(errors, "page and console errors").toEqual([]);
  },
});

// Opens the workspace and waits until the saved case has loaded
// Uploads run OCR on scanned pages unless it's off (#115); only the OCR tests turn it on, so the others don't load tesseract
const tabsAll = new WeakSet();
const ocrOff = new WeakSet();
async function openApp(page, { ocr = false } = {}) {
  if (!ocr && !ocrOff.has(page)) { ocrOff.add(page); await page.addInitScript(() => { try { localStorage.setItem("opencase.ocrAuto", "0"); } catch {} }); }
  // Tests reach into every section, so they start on the workspace's All tab (once per tab session, so a test
  // can still change it; workspace-tabs.spec.js covers the tabs themselves)
  if (!tabsAll.has(page)) {
    tabsAll.add(page);
    await page.addInitScript(() => { try { if (!sessionStorage.getItem("e2eTabs")) { localStorage.setItem("opencase.workspaceTab", "all"); sessionStorage.setItem("e2eTabs", "1"); } } catch {} });
  }
  await page.goto("/");
  await page.waitForFunction(() => window.caseStateLoaded === true, null, { timeout: 15_000 });
  await page.waitForTimeout(400);
}

const fixture = name => path.join(__dirname, "fixtures", name);
const readFixture = name => JSON.parse(fs.readFileSync(fixture(name), "utf8"));

// "kind:badge[tags]" for each card in the document list, in order
const cards = page => page.$$eval("#documentList > .exhibit-card", els => els.map(e =>
  `${e.dataset.refKind}:${e.querySelector(".exhibit-badge")?.textContent.trim()}[${[...e.querySelectorAll(".doc-tags .doc-tag")].map(t => t.textContent.replace("×", "").trim()).join("|")}]`));

// A fake LM Studio model, answered in the browser. `model.script(toolResultCount, body)` returns the SSE reply
// to each chat request; vision requests (response_format) get a fixed exhibit description.
async function fakeModel(page) {
  const model = { requests: [], script: () => sse.text("OK"), delay: 0 };
  await page.route(/localhost:1234/, async route => {
    const url = route.request().url();
    if (url.endsWith("/models")) return route.fulfill({ status: 200, contentType: "application/json", body: '{"data":[{"id":"google/gemma-4-e4b"}]}' });
    const body = JSON.parse(route.request().postData() || "{}");
    model.requests.push(body);
    if (body.response_format) {
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: sse.chunks([{ content: JSON.stringify({ description: "Invoice from Acme dated May 1, 2026, marked PAID, for $1,200 in repairs to the plaintiff's car.", relevance: "Shows payment was made on May 1." }) }]) });
    }
    if (model.delay) await new Promise(r => setTimeout(r, model.delay));
    const toolResults = body.messages.filter(m => m.role === "tool").length;
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: model.script(toolResults, body) });
  });
  return model;
}

const sse = {
  chunks: deltas => deltas.map(d => `data: ${JSON.stringify({ choices: [{ delta: d }] })}\n\n`).join("") + "data: [DONE]\n\n",
  text: t => sse.chunks([{ content: t.slice(0, 10) }, { content: t.slice(10) }]),
  toolCalls: calls => sse.chunks([{ tool_calls: calls.map(([name, args], i) => ({ index: i, id: `call_${Date.now()}_${i}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) }]),
};

module.exports = { test, expect, openApp, fixture, readFixture, cards, fakeModel, sse, collectErrors, routeExternal, signIn, createUser, PASSWORD };
