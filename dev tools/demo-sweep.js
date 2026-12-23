// Sweep the published demo: presses every menu item a visitor can see and lists what went wrong (a script error,
// a request that failed, an error message, or nothing happening). Outside requests are blocked, so anything that
// needs a library from a CDN reports it; those lines are expected.
// Run: OPENCASE_BUNDLE=1 node "dev tools/build-pages.js" /tmp/site && node "dev tools/demo-sweep.js" /tmp/site /tmp/sweep.log
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
// Set SWEEP_CASE to a demo case's key (farm, piper, ...) and give a port as the third argument to run several at once.
// It exits 1 on a script error, a console error or a failed request, so the tests can run it (test/e2e/demo-sweep.spec.js).
const root = process.argv[2], port = Number(process.argv[4] || 13970), demoCase = process.env.SWEEP_CASE || "";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/json" };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]).replace(/^\/SuperSuit/, "");
  let f = path.join(root, p); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end("no"); }
  res.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
}).listen(port, async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
  const page = await ctx.newPage();
  let cur = "start"; const log = [];
  page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|net::ERR_FAILED/.test(m.text())) log.push(`${cur} | console | ${m.text().slice(0, 200)}`); });
  page.on("pageerror", e => log.push(`${cur} | PAGEERROR | ${e.message.slice(0, 200)}`));
  page.on("response", r => { const u = r.url(); if (r.status() >= 400 && /127\.0\.0\.1/.test(u)) log.push(`${cur} | ${r.status()} | ${u.replace(/^.*?:\d+/, "").slice(0, 90)}`); });
  page.on("dialog", d => d.dismiss().catch(() => {}));
  await page.goto(`http://127.0.0.1:${port}/SuperSuit/demo/${demoCase ? `?case=${demoCase}` : ""}`, { waitUntil: "load" });
  await page.waitForFunction(() => window.caseStateLoaded === true, null, { timeout: 60000 });
  await page.waitForTimeout(1000);
  const items = await page.evaluate(() => [...document.querySelectorAll("button.menu-item")].map((el, i) => {
    el.dataset.sweep = i;
    const st = getComputedStyle(el);
    return { i, on: el.getAttribute("onclick") || "", text: (el.querySelector(".menu-item-title") || el).textContent.trim().slice(0, 50), shown: st.display !== "none" && !el.hidden && !el.closest("[hidden]") };
  }));
  const shown = items.filter(x => x.shown && x.on && !/window\.open|location\.|signOut|logout|deleteCase|clearCase|newCase|createNewCase|importCase|print\(|startGuidedTour|openChannel|openPresent/i.test(x.on));
  console.log("items", items.length, "shown", shown.length);
  for (const it of shown) {
    cur = `${it.text} [${it.on.slice(0, 40)}]`;
    try {
      await page.evaluate(i => { window.__toasts = []; const el = document.querySelector(`[data-sweep="${i}"]`); el.click(); }, it.i);
      await page.waitForTimeout(350);
      const seen = await page.evaluate(() => {
        const toasts = [...document.querySelectorAll("#toastRegion .toast")].map(t => `${t.className.replace(/toast\s*/, "")}: ${t.textContent.trim().slice(0, 140)}`);
        document.querySelectorAll("#toastRegion .toast").forEach(t => t.remove());
        const modal = [...document.querySelectorAll(".modal-overlay, .modal, dialog[open]")].filter(m => m.offsetParent !== null || getComputedStyle(m).display !== "none").pop();
        const text = modal ? modal.innerText.trim() : "";
        return { toasts, modal: !!modal, len: text.length, head: text.slice(0, 90).replace(/\n/g, " / "), server: /sign in|server|account|couldn.t|failed|error|not available/i.test(text) ? (text.match(/[^.\n]*(sign in|server|couldn.t|failed|error|not available)[^.\n]*/i) || [""])[0].slice(0, 160) : "" };
      });
      for (const t of seen.toasts) if (/error|warn/i.test(t)) log.push(`${cur} | toast | ${t}`);
      if (!seen.modal && !seen.toasts.length) log.push(`${cur} | nothing visible happened`);
      if (seen.server) log.push(`${cur} | says | ${seen.server}`);
      // close whatever opened
      await page.evaluate(() => { try { document.querySelectorAll(".modal-overlay").forEach(m => { const x = m.querySelector(".modal-close, [aria-label=Close], .btn-close"); if (x) x.click(); else m.remove(); }); document.querySelectorAll("dialog[open]").forEach(d => d.close()); if (window.closeCaseBoard) closeCaseBoard(); } catch (e) { console.error("close " + e.message); } });
      await page.keyboard.press("Escape").catch(() => {});
      await page.waitForTimeout(80);
    } catch (e) { log.push(`${cur} | sweep error | ${e.message.slice(0, 150)}`); }
  }
  fs.writeFileSync(process.argv[3], log.join("\n") + "\n");
  console.log("lines", log.length);
  await b.close(); srv.close();
  const bad = log.filter(l => / \| (PAGEERROR|console|sweep error|[45]\d\d) \| /.test(l));
  if (bad.length) { console.log(bad.slice(0, 30).join("\n")); process.exitCode = 1; }
});
