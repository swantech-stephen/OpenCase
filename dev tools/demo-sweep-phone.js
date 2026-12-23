// The demo sweep on a phone: opens each menu item's window at 390 px with touch, and lists anything that runs off
// the side of the screen and any button, list or box under 32 px tall.
// Run: node "dev tools/demo-sweep-phone.js" /tmp/site /tmp/phone.log [first] [last] [port]
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const root = process.argv[2], from = Number(process.argv[4] || 0), to = Number(process.argv[5] || 1e9), port = Number(process.argv[6] || 13986);
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/json" };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]).replace(/^\/SuperSuit/, "");
  let f = path.join(root, p); if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end("no"); }
  res.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(res);
}).listen(port, async () => {
  const b = await chromium.launch(); const log = [];
  const open = async () => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1)/, r => r.abort());
    const page = await ctx.newPage();
    page.on("dialog", d => d.dismiss().catch(() => {}));
    await page.goto(`http://127.0.0.1:${port}/SuperSuit/demo/`, { waitUntil: "load" });
    await page.waitForFunction(() => window.caseStateLoaded === true, null, { timeout: 60000 });
    await page.waitForTimeout(800);
    await page.evaluate(() => { window.print = () => {}; window.open = () => null; });
    return { ctx, page };
  };
  let { ctx, page } = await open();
  const items = await page.evaluate(() => [...document.querySelectorAll("button.menu-item")].map((el, i) => ({ i, on: el.getAttribute("onclick") || "", text: (el.querySelector(".menu-item-title") || el).textContent.trim().slice(0, 50), shown: getComputedStyle(el).display !== "none" && !el.closest("[hidden]") })));
  const shown = items.filter(x => x.shown && x.on && !/window\.open|location\.|signOut|logout|deleteCase|clearCase|newCase|createNewCase|startEmptyCase|importCase|print\(|startGuidedTour|cycleTheme|triggerImport|Picker\(|exportCase|exportEvidence|loadSample/i.test(x.on)).slice(from, to);
  let n = 0;
  for (const it of shown) {
    if (n && n % 30 === 0) { await ctx.close(); ({ ctx, page } = await open()); }
    n++;
    try {
      await page.evaluate(i => { document.querySelectorAll("button.menu-item")[i].click(); }, it.i);
      await page.waitForTimeout(280);
      const r = await page.evaluate(() => {
        const tops = [...document.querySelectorAll("dialog[open], .modal-overlay, [role=dialog]")].filter(m => m.offsetWidth > 0);
        const top = tops.pop(); if (!top) return null;
        const vw = document.documentElement.clientWidth;
        const scrolls = el => { for (let p = el.parentElement; p && p !== top.parentElement; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if ((o === "auto" || o === "scroll") && p.scrollWidth > p.clientWidth) return true; } return false; };
        const wide = [], small = [];
        for (const el of top.querySelectorAll("*")) {
          if (!el.offsetWidth) continue;
          const box = el.getBoundingClientRect();
          if ((box.right > vw + 2 || box.left < -2) && !scrolls(el) && wide.length < 3) wide.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} ${Math.round(box.left)}..${Math.round(box.right)} "${(el.textContent || el.placeholder || "").trim().slice(0, 30)}"`);
          if (/^(BUTTON|SELECT)$/.test(el.tagName) || (el.tagName === "INPUT" && !/checkbox|radio|hidden|file/.test(el.type))) { if (box.height < 31.5 && box.height > 0 && small.length < 3) small.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} h${Math.round(box.height)} "${(el.textContent || el.placeholder || el.getAttribute("aria-label") || "").trim().slice(0, 24)}"`); }
        }
        const tb = top.getBoundingClientRect();
        return { wide, small, top: `${Math.round(tb.left)}..${Math.round(tb.right)}`, page: document.documentElement.scrollWidth > vw + 2 };
      });
      if (r) {
        for (const w of r.wide) log.push(`${it.text} [${it.on.slice(0, 30)}] | wide | ${w}`);
        for (const s of r.small) log.push(`${it.text} [${it.on.slice(0, 30)}] | small | ${s}`);
        if (r.page) log.push(`${it.text} [${it.on.slice(0, 30)}] | page scrolls sideways | top ${r.top}`);
      }
      await page.evaluate(() => { try { document.querySelectorAll("dialog[open]").forEach(d => d.close()); document.querySelectorAll(".modal-overlay").forEach(m => { const x = m.querySelector(".modal-close, [aria-label=Close]"); if (x) x.click(); else m.remove(); }); for (const f of ["closeCaseBoard", "closeCaseMap", "closeLiveTrial", "closeMockTrial", "closePresentation"]) if (window[f]) window[f](); } catch (e) {} });
      await page.waitForTimeout(50);
    } catch (e) { log.push(`${it.text} | sweep error | ${e.message.slice(0, 120)}`); try { await ctx.close(); } catch {} ({ ctx, page } = await open()); }
  }
  fs.writeFileSync(process.argv[3], log.join("\n") + "\n");
  console.log("windows", shown.length, "lines", log.length);
  await b.close(); srv.close();
});
