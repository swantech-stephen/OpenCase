// Regenerates the README screenshots in docs/screenshots/ (issue #87).
//
//   npm run screenshots
//   npm run screenshots -- --cdn-dir <folder>   (offline: serve the CDN libraries from local npm copies)
//
// It starts its own SuperSuit server on a free port with a throwaway data folder, opens the no-account demo
// (/demo) on one of the fictional demo cases and captures each view. No account, real case or saved data is
// involved. The chat shows a short example thread, because the demo has no AI model to talk to.
//
// Needs Playwright with Chromium: npm install --no-save playwright && npx playwright install chromium
const { spawn } = require("child_process");
const fs = require("fs");
const net = require("net");
const os = require("os");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const OUT = process.env.SCREENSHOT_DIR || path.join(ROOT, "docs", "screenshots");
const DEMO_CASE = "jack"; // Jack and the Beanstalk: plaintiff side, exhibits, chronology, discovery
const WIDTH = 1440;
const HEIGHT = 900;

// The pages load these from CDNs; with --cdn-dir they come from <dir>/node_modules instead
const CDN_FILES = {
  "pdf.min.js": "pdfjs-dist/build/pdf.min.js",
  "pdf.worker.min.js": "pdfjs-dist/build/pdf.worker.min.js",
  "mammoth.browser.min.js": "mammoth/mammoth.browser.min.js",
  "idb-keyval/6.3.0/umd.js": "idb-keyval/dist/umd.js",
  "fflate@0.8.2/umd/index.js": "fflate/umd/index.js"
};

function loadPlaywright() {
  try {
    return require("playwright");
  } catch {
    console.error("Playwright isn't installed. Run: npm install --no-save playwright && npx playwright install chromium");
    process.exit(1);
  }
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

async function startServer() {
  const port = await freePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "opencase-screenshots-"));
  const child = spawn(process.execPath, [path.join(ROOT, "server.js")], {
    cwd: dataDir, // the server keeps ./data under its working folder
    env: { ...process.env, PORT: String(port), HOST: "127.0.0.1", JWT_SECRET: "screenshots-only", AI_KEY_SECRET: "screenshots-only", NODE_ENV: "development" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let log = "";
  child.stdout.on("data", d => { log += d; });
  child.stderr.on("data", d => { log += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`${base}/login.html`);
      return { base, stop: () => { child.kill(); fs.rmSync(dataDir, { recursive: true, force: true }); } };
    } catch {
      await new Promise(r => setTimeout(r, 100));
    }
  }
  child.kill();
  throw new Error(`The server didn't start:\n${log}`);
}

async function main() {
  const cdnIndex = process.argv.indexOf("--cdn-dir");
  const cdnDir = cdnIndex > -1 ? path.resolve(process.argv[cdnIndex + 1]) : null;
  const { chromium } = loadPlaywright();
  const { base, stop } = await startServer();
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 2, colorScheme: "light" });
    if (cdnDir) {
      await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, route => {
        const url = route.request().url();
        const hit = Object.keys(CDN_FILES).find(k => url.endsWith(k));
        if (!hit) return route.abort();
        return route.fulfill({ status: 200, contentType: "application/javascript", body: fs.readFileSync(path.join(cdnDir, "node_modules", CDN_FILES[hit])) });
      });
    }
    const page = await context.newPage();
    const problems = [];
    page.on("pageerror", e => problems.push(e.message));

    await page.goto(`${base}/demo?case=${DEMO_CASE}`);
    await page.waitForFunction(() => window.caseStateLoaded === true);
    await page.evaluate(() => {
      document.getElementById("demoBanner")?.remove();
      // A few custom tags, as a user would add them (issue #82)
      const ex = CaseDocs.exhibits(caseData);
      if (ex[0]) CaseDocs.addTag(caseData, ex[0], "Key");
      if (ex[1]) CaseDocs.addTag(caseData, ex[1], "Damages");
      if (ex[2]) CaseDocs.addTag(caseData, ex[2], "Key");
      renderAllNow();
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(600);
    const shot = async (name, options = {}) => {
      await page.screenshot({ path: path.join(OUT, `${name}.png`), ...options });
      console.log(`docs/screenshots/${name}.png`);
    };
    // The sidebars and the workspace scroll on their own
    const resetScroll = () => page.evaluate(() => {
      ["sidebar-left", "workspace", "sidebar-right"].forEach(id => { const el = document.getElementById(id); if (el) el.scrollTop = 0; });
      window.scrollTo(0, 0);
    });
    const clipOf = async (selector, pad = 0) => {
      const box = await page.locator(selector).first().boundingBox();
      return { x: Math.max(0, box.x - pad), y: Math.max(0, box.y - pad), width: box.width + pad * 2, height: box.height + pad * 2 };
    };

    // 1. The whole workspace, with the Actions required groups folded so more of it shows
    await page.locator('section[aria-labelledby="actionsTitle"] button:has-text("Collapse all")').first().click().catch(() => {});
    await resetScroll();
    await page.waitForTimeout(300);
    await shot("workspace");

    // 2. The document list with its toolbar and tags
    await page.evaluate(() => { setAllDocumentsCollapsed(true); document.getElementById("sidebar-left").scrollTop = 0; });
    await page.waitForTimeout(300);
    await shot("documents", { clip: await clipOf("#sidebar-left") });
    await page.evaluate(() => setAllDocumentsCollapsed(false));

    // 3. The chronology, with exhibit citations as tags
    await page.evaluate(() => setWorkspaceTab("chronology", { scroll: false }));
    await page.evaluate(() => document.querySelector("#timelineList .timeline-item").scrollIntoView({ block: "start" }));
    await page.evaluate(() => { document.getElementById("workspace").scrollTop -= 70; });
    await page.waitForTimeout(300);
    const list = await clipOf("#timelineList", 8);
    const first = await clipOf("#timelineList .timeline-item");
    await shot("chronology", { clip: { x: list.x, y: first.y - 56, width: list.width, height: 560 } });

    // 4. The page viewer
    await page.evaluate(() => setWorkspaceTab("overview", { scroll: false }));
    await resetScroll();
    await page.locator("#documentList img.page-thumb").first().click();
    await page.waitForTimeout(700);
    await shot("page-viewer");
    await page.keyboard.press("Escape");

    // 5. The binder for court
    await page.evaluate(() => exportPrintableBinder());
    await page.waitForTimeout(1200);
    await shot("binder");
    await page.keyboard.press("Escape");

    // 6. Chat in Agent mode, with an example thread (the demo has no AI model)
    await page.evaluate(() => {
      aiAvailable = true;
      chatWidgetState = { open: true, expanded: false, mode: "agent" };
      const ex = CaseDocs.exhibits(caseData);
      const first = ex[0]?.id || "Exhibit 1";
      const second = ex[1]?.id || "Exhibit 2";
      caseData.chatMessages = [
        { role: "user", text: "Analyze the case: review every exhibit and tell me what is still missing." },
        { role: "assistant", kind: "step", text: `Re-analyzed ${first} (page 1) — “What does it show about the goose?”`, ref: first },
        { role: "assistant", kind: "step", text: `Tagged ${second} “Damages”`, ref: second },
        { role: "assistant", kind: "step", text: "Cited " + first + " in event 2", timelineIndex: 1 },
        { role: "assistant", text: `**Done.** ${first} now has a description, and it supports event 2 in the chronology.\n\nStill missing:\n- Your own description of ${second}\n- A dated event for when the harp was taken` }
      ];
      updateChatWidgetVisibility();
      renderCaseChat();
      document.getElementById("chatMessages").scrollTop = 0;
    });
    await page.waitForTimeout(400);
    await shot("chat-agent", { clip: await clipOf("#chatWidgetPanel", 16) });
    await page.evaluate(() => { chatWidgetState.open = false; aiAvailable = false; updateChatWidgetVisibility(); });

    const dialogClip = async () => clipOf("dialog[open]", 0);
    const closeDialogs = () => page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));

    // 7. Discovery: their request for production with the exhibits linked to it
    await page.evaluate(() => {
      const ex = CaseDocs.exhibits(caseData);
      const theirs = (caseData.documentRequests || []).findIndex(r => !PartySide.isOurs(r, caseData.partyRole));
      if (theirs >= 0 && ex[0]) ProductionExport.setResponsive(caseData, theirs, ex.slice(0, 2).map(e => ProductionExport.keyOf(e)));
      if (theirs >= 0 && ex[1]) ProductionExport.setPages(caseData, theirs, ProductionExport.keyOf(ex[1]), [1]);
      renderAllNow();
      setWorkspaceTab("discovery", { scroll: false });
      document.getElementById("workspace").scrollTop = 0;
    });
    await page.waitForTimeout(400);
    {
      const section = page.locator('section[aria-labelledby="documentRequestsTitle"]');
      await section.evaluate(el => el.scrollIntoView({ block: "start" }));
      await page.waitForTimeout(300);
      await section.screenshot({ path: path.join(OUT, "discovery.png") });
      console.log("docs/screenshots/discovery.png");
    }
    await page.evaluate(() => setWorkspaceTab("overview", { scroll: false }));

    // 8. Producing evidence for their requests
    await page.evaluate(() => { exportEvidenceZip(); });
    await page.waitForSelector("dialog[open]");
    await page.waitForTimeout(500);
    await shot("production", { clip: await dialogClip() });
    await closeDialogs();

    // 9. The case board: every claim and element, the facts, exhibits and discovery behind them, connected
    await page.evaluate(() => {
      openCaseBoard();
      caseBoardStart();
      caseBoardCancelJob();
      const b = CaseBoard.boardOf(caseData);
      const cat = CaseBoard.catalog(caseData);
      ["event", "exhibit"].forEach(t => cat.filter(c => c.type === t).forEach(c => CaseBoard.addCard(caseData, t, c.key)));
      cat.filter(c => c.type === "interrogatory").slice(0, 2).forEach(c => CaseBoard.addCard(caseData, "interrogatory", c.key));
      cat.filter(c => c.type === "request").slice(0, 2).forEach(c => CaseBoard.addCard(caseData, "request", c.key));
      const of = t => b.cards.filter(c => c.type === t);
      const el = of("element"), ev = of("event"), ex = of("exhibit"), rog = of("interrogatory"), rfp = of("request");
      const link = (from, to, type, opts) => from && to && CaseBoard.connect(caseData, from.id, to.id, type, opts);
      // Facts → elements (Count 1 and 2: owned, took, demanded, value; Count 3: owned, entered, damages)
      link(ev[0], el[0], "proves"); link(ev[0], el[4], "proves");
      link(ev[4], el[1], "proves"); link(ev[5], el[5], "proves");
      link(ev[6], el[2], "proves"); link(ev[6], el[6], "proves");
      link(ev[3], el[9], "proves"); link(ev[7], el[9], "supports"); link(ev[8], el[10], "supports");
      link(ev[1], el[1], "contradicts", { note: "He says the cow paid for it" });
      link(ev[2], ev[3], "related");
      // Exhibits → facts, to the page
      link(ex[2], ev[0], "proves", { pages: [1] }); link(ex[0], ev[1], "supports", { pages: [1] });
      link(ex[1], ev[3], "supports", { pages: [1] }); link(ex[3], ev[6], "proves", { pages: [1] });
      // Discovery, and two links the agent suggested, waiting to be accepted
      link(rog[0], el[1], "contradicts"); link(rog[1], ev[4], "supports");
      link(rfp[0], ex[2], "related", { proposed: true, note: "The 1998 inventory answers RFP 1" });
      link(ex[3], el[6], "proves", { proposed: true, note: "The demand letter shows the refusal" });
      // Leave off what nothing connects to yet, so the picture is the web of proof
      b.cards.filter(c => !b.links.some(l => l.from === c.id || l.to === c.id)).forEach(c => CaseBoard.removeCard(caseData, c.id));
      renderCaseBoard();
    });
    // Of the arrangements, use the one whose shape best fills a wide screen
    await page.evaluate(async () => {
      const b = CaseBoard.boardOf(caseData);
      const shapeOf = () => {
        const xs = b.cards.map(c => c.x), ys = b.cards.map(c => c.y);
        return (Math.max(...xs) - Math.min(...xs) + 240) / (Math.max(...ys) - Math.min(...ys) + 160);
      };
      let best = null;
      for (const mode of ["best", "spread", "mindmap", "claims", "flow", "timeline"]) {
        await caseBoardArrange(mode, { quiet: true });
        const off = Math.abs(Math.log(shapeOf() / 2));
        if (!best || off < best.off) best = { mode, off };
      }
      window.__boardMode = best.mode;
      await caseBoardArrange(best.mode, { quiet: true });
    });
    await page.waitForTimeout(1200);
    await page.evaluate(() => caseBoardFit());
    await page.waitForTimeout(500);
    await shot("case-board");

    // 9b. One exhibit card opened up, close: its details, page thumbnails (cited pages marked) and connections
    await page.evaluate(() => {
      const card = CaseBoard.boardOf(caseData).cards.filter(c => c.type === "exhibit")[2];
      CaseBoard.setExpanded(caseData, card.id, true);
      const view = CaseBoard.boardOf(caseData).view;
      view.zoom = 1;
      view.x = 500 - card.x;
      view.y = 20 - card.y;
      renderCaseBoard();
    });
    await page.waitForTimeout(2000);
    await shot("case-board-card", { clip: await clipOf("#caseBoard .board-card.is-expanded", 40) });
    await page.evaluate(() => { CaseBoard.boardOf(caseData).cards.forEach(c => CaseBoard.setExpanded(caseData, c.id, false)); renderCaseBoard(); });

    // 9c. Focus on one claim, two steps out: its elements, the facts behind them and the exhibits behind those
    await page.evaluate(async () => {
      caseBoardUI.focus = CaseBoard.boardOf(caseData).cards.find(c => c.type === "count").id;
      caseBoardUI.depth = 2;
      renderCaseBoard();
      await caseBoardArrange("flow", { quiet: true });
    });
    await page.waitForTimeout(1200);
    await page.evaluate(() => caseBoardFit());
    await page.waitForTimeout(500);
    await shot("case-board-focus");
    await page.evaluate(() => { caseBoardUI.focus = null; caseBoardUI.depth = 1; renderCaseBoard(); });

    // 9d. The same board in 3D, spread out so lines pass in front of and behind each other
    await page.evaluate(async () => { await caseBoardArrange(window.__boardMode, { quiet: true }); caseBoard3DToggle(); await caseBoard3DSpread(); });
    await page.waitForTimeout(1200);
    await page.evaluate(() => { caseBoardFit(); document.querySelectorAll(".toast-region").forEach(t => t.remove()); });
    await page.waitForTimeout(600);
    await shot("case-board-3d");
    await page.evaluate(() => caseBoard3DToggle());

    // 10. The proof chart
    await page.evaluate(() => { caseBoardUI.tab = "chart"; renderCaseBoard(); });
    await page.waitForTimeout(400);
    await shot("proof-chart");
    await page.evaluate(() => { caseBoardUI.tab = "board"; closeCaseBoard(); });

    // 11. The agent's skills
    await page.evaluate(() => { aiAvailable = true; openAgentSkills(); });
    await page.waitForSelector("dialog[open]");
    await page.waitForTimeout(400);
    await shot("agent-skills", { clip: await dialogClip() });
    await closeDialogs();
    await page.evaluate(() => { aiAvailable = false; });

    // 12. Damages, each line backed by an exhibit
    await page.evaluate(() => {
      const ex = CaseDocs.exhibits(caseData);
      const cite = n => (ex[n] ? `${ex[n].id}, Pg 1` : "");
      Damages.addLine(caseData, { category: "Repair and replacement", description: "Golden harp (appraised value)", amount: "4,800", date: "2026-03-02", cite: cite(0) });
      Damages.addLine(caseData, { category: "Repair and replacement", description: "Hen that lays golden eggs", amount: "12,500", date: "2026-03-09", cite: cite(1) });
      Damages.addLine(caseData, { category: "Out-of-pocket", description: "Castle door and beanstalk damage", amount: "1,375.40", date: "2026-03-15", cite: cite(2) });
      openDamages();
    });
    await page.waitForSelector("dialog[open]");
    await page.waitForTimeout(400);
    await shot("damages", { clip: await dialogClip() });
    await closeDialogs();

    // 13. The newer tools: each opens a dialog straight from the case file
    const tools = [
      ["deadlines", "openDeadlines()"],
      ["motion-builder", "openMotionBuilder()"],
      ["deficiencies", "openDeficiencies()"],
      ["custody", "openCustody()"]
    ];
    for (const [name, call] of tools) {
      if (process.env.ONLY && !process.env.ONLY.split(",").includes(name)) continue;
      try {
        await page.evaluate(c => { aiAvailable = true; (0, eval)(c); }, call);
        await page.waitForSelector("dialog[open]", { timeout: 5000 });
        await page.evaluate(() => { document.activeElement?.blur(); document.querySelectorAll("dialog[open], dialog[open] *").forEach(el => { el.scrollTop = 0; }); });
        await page.waitForTimeout(600);
        await shot(name, { clip: await dialogClip() });
      } catch (err) { problems.push(`${name}: ${err.message}`); }
      await closeDialogs();
    }
    // Mock trial and live trial take over the whole window
    for (const [name, call, close, height] of [["mock-trial", "openMockTrial()", "#mockTrial", 470], ["live-trial", "openLiveTrial()", "#liveTrial", 640]]) {
      if (process.env.ONLY && !process.env.ONLY.split(",").includes(name)) continue;
      try {
        await page.evaluate(c => { aiAvailable = true; (0, eval)(c); }, call);
        await page.waitForSelector(close, { timeout: 5000 });
        await page.waitForTimeout(600);
        await shot(name, { clip: { x: 0, y: 0, width: WIDTH, height } });
      } catch (err) { problems.push(`${name}: ${err.message}`); }
      await page.evaluate(sel => document.querySelector(sel)?.remove(), close);
    }
    await page.evaluate(() => { aiAvailable = false; });

    // 14. The everyday records, on the lived-in demo case (its notes, payments and people are filled in)
    await page.evaluate(() => loadSampleMatter(DemoCases.FEATURED));
    await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelectorAll(".toast-region").forEach(t => t.remove()));
    for (const [name, call] of [["testify", "openTestify()"], ["payments", "openPayments()"], ["people", "openPeople()"]]) {
      if (process.env.ONLY && !process.env.ONLY.split(",").includes(name)) continue;
      try {
        await page.evaluate(c => { (0, eval)(c); }, call);
        await page.waitForSelector("dialog[open]", { timeout: 5000 });
        await page.evaluate(() => { document.activeElement?.blur(); document.querySelectorAll("dialog[open], dialog[open] *").forEach(el => { el.scrollTop = 0; }); });
        await page.waitForTimeout(600);
        await shot(name, { clip: await dialogClip() });
      } catch (err) { problems.push(`${name}: ${err.message}`); }
      await closeDialogs();
    }
    // 14b. The phone apps: the home a phone opens from the QR code, and two of its apps, side by side
    if (!process.env.ONLY || process.env.ONLY.split(",").includes("phone-apps")) {
      try {
        // Phone apps need an account (the demo has none): the first account on this throwaway server
        const acctCtx = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT } });
        const acct = await acctCtx.newPage();
        await acct.goto(`${base}/login.html`);
        await acct.evaluate(async () => {
          await fetch("/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "screenshots@example.com", password: "screenshots-only-1A!" }) });
        });
        await acct.goto(`${base}/`);
        await acct.waitForFunction(() => window.caseStateLoaded === true);
        await acct.evaluate(() => loadSampleMatter(DemoCases.FEATURED));
        await acct.locator("#phoneAppsBtn").click();
        const hub = acct.locator("dialog[open]").last().locator(".pa-hub");
        await hub.locator('input[name="paHubNew"]').first().waitFor();
        const want = ["scanner", "quicklog", "recorder", "receipts", "mileage", "court", "sweep"];
        for (const box of await hub.locator('input[name="paHubNew"]').all()) await box.setChecked(want.includes(await box.getAttribute("value")));
        await hub.getByRole("button", { name: "Add to my phone" }).click();
        const link = (await hub.locator(".phone-qr-url").textContent()).trim();
        const url = new URL(new URL(link).pathname, acct.url()).href;
        const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
        const phone = await phoneCtx.newPage();
        const screens = [];
        const snap = async () => screens.push(`data:image/png;base64,${(await phone.screenshot()).toString("base64")}`);
        await phone.goto(url);
        await phone.locator(".hub-app").first().waitFor();
        await phone.waitForTimeout(500);
        await snap();
        await phone.locator(".hub-app", { hasText: "Quick log" }).click();
        await phone.locator("#cpApp button").first().waitFor();
        await phone.waitForTimeout(400);
        await snap();
        await phone.locator(".cp-home").click();
        await phone.locator(".hub-app", { hasText: "Receipts" }).click();
        await phone.locator("#rcAmount").fill("84.17");
        await phone.waitForTimeout(400);
        await snap();
        await phoneCtx.close();
        // Three phones on one picture
        const sheet = await browser.newPage({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: 1 });
        await sheet.setContent(`<!DOCTYPE html><html><head><style>
          html, body { margin: 0; }
          body { width: 1400px; height: 860px; background: #eef1f5; display: flex; justify-content: center; align-items: center; gap: 44px; }
          .phone { width: 390px; height: 760px; border-radius: 34px; border: 9px solid #1c2530; overflow: hidden; background: #ffffff; box-shadow: 0 18px 44px rgba(20, 30, 45, 0.28); }
          .phone img { display: block; width: 390px; height: 760px; }
        </style></head><body>${screens.map(src => `<div class="phone"><img src="${src}" alt=""></div>`).join("")}</body></html>`, { waitUntil: "load" });
        await sheet.screenshot({ path: path.join(OUT, "phone-apps.png") });
        console.log("docs/screenshots/phone-apps.png");
        await sheet.close();
        await acctCtx.close();
      } catch (err) { problems.push(`phone-apps: ${err.message}`); }
      await closeDialogs();
    }

    // 14b. A records matter: the farm demo, which is not a lawsuit (#1368)
    await page.evaluate(() => loadSampleMatter("farm"));
    await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelectorAll(".toast-region").forEach(t => t.remove()));
    await resetScroll();
    if (!process.env.ONLY || process.env.ONLY.split(",").includes("records-workspace")) await shot("records-workspace");
    for (const [name, call] of [["records-overview", "openRecordsOverview()"], ["renewals", "openRenewals()"], ["equipment", "openEquipment()"], ["sales-log", "openSalesLog()"]]) {
      if (process.env.ONLY && !process.env.ONLY.split(",").includes(name)) continue;
      try {
        await page.evaluate(c => { (0, eval)(c); }, call);
        await page.waitForSelector("dialog[open]", { timeout: 5000 });
        await page.evaluate(() => { document.activeElement?.blur(); document.querySelectorAll("dialog[open], dialog[open] *").forEach(el => { el.scrollTop = 0; }); });
        await page.waitForTimeout(600);
        await shot(name, { clip: await dialogClip() });
      } catch (err) { problems.push(`${name}: ${err.message}`); }
      await closeDialogs();
    }

    await page.evaluate(key => loadSampleMatter(key), DEMO_CASE);
    await page.waitForTimeout(500);
    await page.evaluate(() => document.querySelectorAll(".toast-region").forEach(t => t.remove()));

    // 15. Dark theme
    await page.evaluate(() => applyTheme("dark"));
    await resetScroll();
    await page.waitForTimeout(800);
    await shot("workspace-dark");

    if (problems.length) console.warn("Page errors while capturing:\n" + problems.join("\n"));
  } finally {
    await browser.close();
    stop();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
