// A deeper sweep of the published demo than demo-sweep.js: opens each menu item's window and presses up to 14
// buttons inside it once (not Close, Delete, downloads or anything that opens a file picker), listing script
// errors, failed requests and error messages. Most messages are a form saying what it needs; read them for
// wording a person shouldn't see. It takes about 10 minutes; give a range of windows to split it.
// Run: node "dev tools/demo-sweep-deep.js" /tmp/site /tmp/deep.log [first] [last] [port]
// Set SWEEP_CASE to a demo case's key (pigs, goldilocks, jack, hansel, piper, farm), SWEEP_MAX to the number of
// buttons pressed per window (0 for all of them), and SWEEP_FILL=1 to fill each window's empty fields with
// plausible values first, so the code after a form's checks runs too. It exits 1 on a script error or a failed
// request (not on a form's message).
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const root = process.argv[2], from = Number(process.argv[4] || 0), to = Number(process.argv[5] || 1e9), port = Number(process.argv[6] || 13980);
const demoCase = process.env.SWEEP_CASE || "", maxPress = process.env.SWEEP_MAX === undefined ? 14 : Number(process.env.SWEEP_MAX) || 1e9, fill = process.env.SWEEP_FILL === "1";
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/json" };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]).replace(/^\/SuperSuit/, "");
  let f = path.join(root, p); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end("no"); }
  res.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
}).listen(port, async () => {
  const b = await chromium.launch();
  const log = []; let cur = "start";
  const open = async () => {
    const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
    const page = await ctx.newPage();
    page.on("pageerror", e => log.push(`${cur} | PAGEERROR | ${e.message.slice(0, 220)}`));
    page.on("console", m => { if (m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text())) log.push(`${cur} | console | ${m.text().slice(0, 200)}`); });
    page.on("response", r => { if (r.status() >= 400 && /127\.0\.0\.1/.test(r.url())) log.push(`${cur} | ${r.status()} | ${r.url().replace(/^.*?:\d+/, "").slice(0, 90)}`); });
    page.on("dialog", d => d.dismiss().catch(() => {}));
    await page.goto(`http://127.0.0.1:${port}/SuperSuit/demo/${demoCase ? `?case=${demoCase}` : ""}`, { waitUntil: "load" });
    await page.waitForFunction(() => window.caseStateLoaded === true, null, { timeout: 60000 });
    await page.waitForTimeout(800);
    await page.evaluate(() => { window.print = () => {}; window.open = () => null; HTMLInputElement.prototype.click = function () { if (this.type !== "file") HTMLElement.prototype.click.call(this); }; HTMLAnchorElement.prototype.click = function () {}; });
    return { ctx, page };
  };
  let { ctx, page } = await open();
  const items = await page.evaluate(() => [...document.querySelectorAll("button.menu-item")].map((el, i) => ({ i, on: el.getAttribute("onclick") || "", text: (el.querySelector(".menu-item-title") || el).textContent.trim().slice(0, 50), shown: getComputedStyle(el).display !== "none" && !el.closest("[hidden]") })));
  const shown = items.filter(x => x.shown && x.on && !/window\.open|location\.|signOut|logout|deleteCase|clearCase|newCase|createNewCase|startEmptyCase|importCase|print\(|startGuidedTour|cycleTheme|triggerImport|Picker\(|exportCase|exportEvidence|loadSample/i.test(x.on)).slice(from, to);
  console.log("windows", shown.length);
  let n = 0, pressed = 0;
  for (const it of shown) {
    if (n && n % 25 === 0) { await ctx.close(); ({ ctx, page } = await open()); }
    n++;
    cur = `${it.text} [${it.on.slice(0, 36)}]`;
    try {
      await page.evaluate(i => { document.querySelectorAll("button.menu-item")[i].click(); }, it.i);
      await page.waitForTimeout(300);
      // The topmost thing that opened
      const count = await page.evaluate(() => {
        const tops = [...document.querySelectorAll("dialog[open], .modal-overlay, [role=dialog]")].filter(m => m.offsetWidth > 0);
        const top = tops.pop(); if (!top) return 0;
        const btns = [...top.querySelectorAll("button, [role=button]")].filter(x => x.offsetWidth > 0 && !x.disabled && !/close|cancel|delete|remove|clear|reset|sign out|^×$|^x$|done|^ok$|print|download|export|upload|choose|browse|record|camera|microphone|listen|speak|read aloud/i.test((x.textContent + " " + (x.getAttribute("aria-label") || "") + " " + (x.className || "")).trim()));
        btns.forEach((x, k) => x.dataset.deep = k);
        window.__deepTop = top;
        return btns.length;
      });
      // Fill what is empty: a date for a date, a number for a number, the second choice of a list, words elsewhere
      if (fill) await page.evaluate(() => {
        const top = window.__deepTop, day = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
        const set = (el, v) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };
        for (const el of top.querySelectorAll("input, textarea, select")) {
          if (el.offsetWidth === 0 || el.disabled || el.readOnly || el.value) continue;
          const hint = `${el.name} ${el.id} ${el.placeholder} ${el.getAttribute("aria-label") || ""} ${(el.closest("label") || {}).textContent || ""}`.toLowerCase();
          if (el.tagName === "SELECT") { if (el.options.length > 1) set(el, el.options[1].value); continue; }
          if (el.tagName === "TEXTAREA") { set(el, "The fence along the north field was repaired on the first Monday of the month."); continue; }
          if (el.type === "date") set(el, day);
          else if (el.type === "number") set(el, "12");
          else if (el.type === "time") set(el, "09:30");
          else if (el.type === "email") set(el, "pat@example.com");
          else if (el.type === "tel") set(el, "555-0100");
          else if (el.type === "url") set(el, "https://example.com");
          else if (el.type === "text" || el.type === "search" || !el.type) set(el, /date|when|due|\bday\b/.test(hint) ? day : /amount|cost|price|\$|rate|total|paid|hours|miles|acres|qty|quantity|number of/.test(hint) ? "12" : /email/.test(hint) ? "pat@example.com" : /phone/.test(hint) ? "555-0100" : "Pat Example");
        }
      }).catch(e => log.push(`${cur} | fill error | ${e.message.slice(0, 160)}`));
      // A press can redraw the window, so the buttons are looked up again each time and told apart by their words
      const done = [];
      for (let k = 0; k < Math.min(Math.max(count, 1) * 3, maxPress); k++) {
        const label = await page.evaluate(done => {
          const tops = [...document.querySelectorAll("dialog[open], .modal-overlay, [role=dialog]")].filter(m => m.offsetWidth > 0);
          const top = tops.includes(window.__deepTop) ? window.__deepTop : tops.pop(); if (!top) return null;
          window.__deepTop = top;
          const seen = {};
          for (const x of top.querySelectorAll("button, [role=button]")) {
            if (x.offsetWidth === 0 || x.disabled) continue;
            const words = (x.textContent + " " + (x.getAttribute("aria-label") || "") + " " + (x.className || "")).trim();
            if (/close|cancel|delete|remove|clear|reset|sign out|^×$|^x$|done|^ok$|print|download|export|upload|choose|browse|record|camera|microphone|listen|speak|read aloud/i.test(words)) continue;
            const t = (x.textContent.trim() || x.getAttribute("aria-label") || x.className).slice(0, 40);
            seen[t] = (seen[t] || 0) + 1;
            const key = `${t}#${seen[t]}`;
            if (done.includes(key)) continue;
            x.click();
            return key;
          }
          return null;
        }, done).catch(e => `EVAL ${e.message.slice(0, 80)}`);
        if (label === null) break;
        done.push(label);
        pressed++;
        const before = cur; cur = `${before} > ${label}`;
        await page.waitForTimeout(180);
        // an inner dialog (confirm, prompt) that the press opened: cancel it
        await page.evaluate(() => { const ds = [...document.querySelectorAll("dialog[open]")]; if (ds.length > 1 || (ds.length === 1 && ds[0] !== window.__deepTop && !ds[0].contains(window.__deepTop))) { const d = ds.pop(); const c = [...d.querySelectorAll("button")].find(b => /cancel|close|no\b|not now|ok/i.test(b.textContent)); if (c) c.click(); else d.close(); } });
        const errs = await page.evaluate(() => { const t = [...document.querySelectorAll("#toastRegion .toast-error")].map(t => t.textContent.trim().slice(0, 160)); document.querySelectorAll("#toastRegion .toast").forEach(t => t.remove()); return t; });
        for (const e of errs) log.push(`${cur} | toast | ${e}`);
        cur = before;
      }
      await page.evaluate(() => { try { document.querySelectorAll("dialog[open]").forEach(d => d.close()); document.querySelectorAll(".modal-overlay").forEach(m => { const x = m.querySelector(".modal-close, [aria-label=Close]"); if (x) x.click(); else m.remove(); }); for (const f of ["closeCaseBoard", "closeCaseMap", "closeLiveTrial", "closeMockTrial", "closePresentation"]) if (window[f]) window[f](); if (window.caseChatRun && window.stopCaseChat) stopCaseChat(); } catch (e) { console.error("close: " + e.message); } });
      await page.waitForTimeout(60);
    } catch (e) { log.push(`${cur} | sweep error | ${e.message.slice(0, 160)}`); try { await ctx.close(); } catch {} ({ ctx, page } = await open()); }
  }
  fs.writeFileSync(process.argv[3], log.join("\n") + "\n");
  console.log("pressed", pressed, "lines", log.length);
  await b.close(); srv.close();
  const bad = log.filter(l => / \| (PAGEERROR|console|sweep error|fill error|[45]\d\d) \| /.test(l));
  if (bad.length) { console.log(bad.slice(0, 20).join("\n")); process.exitCode = 1; }
});
