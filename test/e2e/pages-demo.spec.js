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
  // As the Pages workflow builds it: the modules and styles joined into one file each
  execFileSync(process.execPath, [path.join(__dirname, "..", "..", "dev tools", "build-pages.js"), site], { env: { ...process.env, OPENCASE_BUNDLE: "1" } });
  // And as a plain build, each module its own file
  execFileSync(process.execPath, [path.join(__dirname, "..", "..", "dev tools", "build-pages.js"), path.join(dir, "plain", "SuperSuit")]);
  server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split("?")[0]);
    if (url.startsWith("/api/") || url.startsWith("/SuperSuit/demo/api/")) apiCalls.push(url);
    let file = url.startsWith("/SuperSuit/") || url.startsWith("/plain/SuperSuit/") ? path.join(dir, url) : null;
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
  await expect(page.locator("h1")).toHaveText("Your documents, records and cases in one private place.");
  await expect(page.locator('a[href*="login"], #plans')).toHaveCount(0);
  await expect(page.locator(".demo-case")).toHaveCount(await page.evaluate(() => DEMO_CASE_LIST.length));
  await expect(page.locator(".demo-case").first()).toHaveAttribute("href", /^demo\/\?case=\w+/);
  expect(await page.evaluate(async () => { for (const i of document.images) { i.loading = "eager"; await i.decode().catch(() => {}); } return [...document.images].filter(i => !i.naturalWidth).length; })).toBe(0);
  // A shared link shows a picture and a title: the picture's address is complete and the file is there
  const preview = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('meta[property^="og:"], meta[name^="twitter:"], link[rel="icon"], link[rel="canonical"]')]
    .map(m => [m.getAttribute("property") || m.getAttribute("name") || m.rel, m.content || m.getAttribute("href")])));
  expect(preview["og:image"]).toBe("https://swantech-stephen.github.io/SuperSuit/docs/screenshots/social-card.png");
  expect(preview["og:url"]).toBe("https://swantech-stephen.github.io/SuperSuit/");
  expect(preview.canonical).toBe("https://swantech-stephen.github.io/SuperSuit/");
  expect(preview["twitter:card"]).toBe("summary_large_image");
  expect(preview["og:title"]).toMatch(/SuperSuit/);
  for (const file of ["docs/screenshots/social-card.png", preview.icon]) expect((await page.request.get(`${base}/SuperSuit/${file}`)).status(), file).toBe(200);
  await page.getByRole("link", { name: "Try the demo, no account needed" }).click();
  await expect(page).toHaveURL(/\/SuperSuit\/demo\/$/);
  await expect(page.locator("#demoBanner")).toBeVisible();
  await expect(page.locator("#demoBanner a")).toHaveAttribute("href", /github\.com\/swantech-stephen\/SuperSuit/);
  expect(await page.evaluate(() => [window.IS_DEMO, window.STATIC_DEMO, typeof caseData.caseInfo])).toEqual([true, true, "object"]);
  // The first fictional case's chronology is on the page
  const first = await page.evaluate(() => (DEMO_CASES[DemoCases.FEATURED].data.timeline[0].event || "").slice(0, 40));
  expect(first).not.toBe("");
  await expect(page.getByText(first).first()).toBeAttached();
  if (process.env.PAGES_SHOT) await page.screenshot({ path: process.env.PAGES_SHOT });
  expect(apiCalls).toEqual([]);
  expect(errors.filter(e => !/404|Failed to load resource/.test(e))).toEqual([]);
  await context.close();
});

// A first-time visitor's view: the demo loads in a few requests, opens on current dates with nothing overdue, and
// every demo case reads like a worked case (each exhibit says what it is and why it matters)
test("the Pages demo is quick to load and every demo case opens current, with nothing overdue", async ({ browser }) => {
  const context = await browser.newContext();
  await routeExternal(context);
  const page = await context.newPage();
  const errors = [];
  collectErrors(page, errors);
  const own = [];
  page.on("request", r => { if (r.url().startsWith(base)) own.push(r.url()); });
  await page.goto(`${base}/SuperSuit/demo/`);
  await page.waitForFunction(() => window.caseStateLoaded === true);
  await expect(page.locator("#demoBanner")).toBeVisible();
  // One script and one stylesheet, not a file per module
  expect(own.filter(u => /\/modules\//.test(u))).toEqual([]);
  expect(own.length).toBeLessThan(25);
  // It opens on the lived-in case: its people, notes, payments and letters are there, and a hearing is ahead
  expect(await page.evaluate(() => [DemoCases.FEATURED, caseData.caseInfo.defendant, People.list(caseData).length, Testify.list(caseData).length,
    Payments.state(caseData).lines.length, Correspondence.list(caseData).length, "demoExtras" in caseData]))
    .toEqual(["piper", "Hamelin Market Hall Association, Inc.", 4, 7, 4, 3, false]);   // 4 notes and 3 that say when, where and who
  await expect(page.locator("#workspace")).toContainText("Hearing on Plaintiff's motion to compel");
  await page.evaluate(() => { openPeople(); });
  await expect(page.locator("dialog[open]")).toContainText("Make witness list");
  expect(await page.locator("dialog[open] input").evaluateAll(els => els.some(e => e.value === "Ines Kessler"))).toBe(true);
  await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => d.close()));
  // The case board is already built: claims, their elements, the proof, and one suggested link to accept
  await page.evaluate(() => { openCaseBoard(); });
  await expect(page.locator("#caseBoard .board-card")).toHaveCount(24);
  await expect(page.locator("#caseBoard")).toContainText("No proof yet");
  await expect(page.locator("#caseBoard")).toContainText("Disputed");
  // It is arranged once on opening, with every card inside the window
  await expect.poll(() => page.evaluate(() => caseData.board.arrangeOnOpen === undefined)).toBe(true);
  await expect.poll(() => page.evaluate(() => {
    const stage = document.querySelector("#caseBoard .board-viewport").getBoundingClientRect();
    return [...document.querySelectorAll("#caseBoard .board-card")].every(el => { const r = el.getBoundingClientRect(); return r.left >= stage.left - 1 && r.right <= stage.right + 1 && r.top >= stage.top - 1 && r.bottom <= stage.bottom + 1; });
  })).toBe(true);
  await page.evaluate(() => { closeCaseBoard(); });
  // Watch the agent work: a recorded run, played with the real tools (the demo has no AI model)
  expect(await page.evaluate(() => [aiAvailable, CaseBoard.boardOf(caseData).links.filter(l => l.proposed).length])).toEqual([false, 1]);
  await expect(page.locator("#chatLauncher")).toBeHidden();
  await page.evaluate(() => { playDemoAgentRun({ fast: true }); });
  const chat = page.locator("#chatMessages");
  await expect(chat).toContainText("A recorded run.");
  await expect(chat).toContainText("Accepted 1 suggested link on the case board");
  await expect(chat).toContainText("Linked on the case board: Exhibit 3, Pg 1 proves Count 2 element 3");
  await expect(chat).toContainText("Due next:");
  await expect.poll(() => page.evaluate(() => caseChatRun)).toBeNull();
  // The tools changed the case: the suggestion is accepted, and the element with no proof has some
  const after = await page.evaluate(() => ({
    proposed: CaseBoard.boardOf(caseData).links.filter(l => l.proposed).length,
    statuses: CaseBoard.proofChart(caseData).flatMap(c => c.elements.map(e => e.status)),
    reply: caseData.chatMessages.filter(m => !m.kind).pop().text
  }));
  expect(after.proposed).toBe(0);
  expect(after.statuses).not.toContain("none");
  // The closing message's date is this case's next deadline, as Deadlines shows it
  const due = await page.evaluate(() => ClerkDates.formatDate(DeadlineRules.list(caseData).filter(d => !d.done && d.due).sort((a, b) => a.due.localeCompare(b.due))[0].due));
  expect(after.reply).toContain(due);
  if (process.env.AGENT_SHOT) await page.screenshot({ path: process.env.AGENT_SHOT });
  // Undo the agent's changes puts the case back (the demo keeps no History, so the run kept a copy in memory)
  await chat.getByRole("button", { name: "Undo the agent's changes" }).click();
  await expect(chat).toContainText("Undone. The case is as it was before the run.");
  await expect(chat.getByRole("button", { name: "Undo the agent's changes" })).toHaveCount(0);
  expect(await page.evaluate(() => [CaseBoard.boardOf(caseData).links.filter(l => l.proposed).length, CaseBoard.proofChart(caseData).flatMap(c => c.elements.map(e => e.status)).filter(s => s === "none").length]))
    .toEqual([1, 1]);
  expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0);
  // A message typed afterwards gets a plain answer, not an error
  await page.locator("#chatInput").fill("And what about the counterclaim?");
  await page.locator("#chatInput").press("Enter");
  await expect(chat).toContainText("This is the demo, so there is no AI model");
  await expect(chat).not.toContainText("Could not reach AI provider");
  await expect.poll(() => page.evaluate(() => caseChatRun)).toBeNull();
  // Switching case closes the thread: a recording belongs to the case it played on
  await page.locator("#demoCasePick").selectOption("jack");
  await expect(page.locator("#chatWidgetPanel")).toBeHidden();
  // Every demo case has a recorded run (#1355). Each one's steps all work, it changes the case, and Undo puts it back.
  const state = () => page.evaluate(() => JSON.stringify([caseData.timeline, caseData.documentRequests, caseData.interrogatories, CaseBoard.boardOf(caseData).links, ProductionExport.requests(caseData), caseData.renewals, Payments.state(caseData).lines]));
  for (const key of await page.evaluate(() => Object.keys(DEMO_CASES).filter(k => k !== "piper"))) {
    await page.locator("#demoCasePick").selectOption(key);
    await expect(page.locator("#demoAgentRunBtn"), key).toBeVisible();
    const before = await state();
    await page.evaluate(() => { playDemoAgentRun({ fast: true }); });
    const undo = chat.getByRole("button", { name: "Undo the agent's changes" });
    await expect(undo, key).toBeVisible();
    const run = await page.evaluate(() => ({
      steps: caseData.chatMessages.filter(m => m.kind === "step").map(m => m.text),
      reply: caseData.chatMessages.filter(m => !m.kind).pop().text,
      wanted: DEMO_AGENT_RUNS[document.getElementById("demoCasePick").value].turns.flatMap(t => t.tools || []).filter(([name, args]) => /^(link_|cite_|review_)/.test(name) || (name === "expenses" && args.action === "guess") || name === "renewals").length
    }));
    // Each change the recording asks for was made (a step is shown for it), and none was refused
    expect(run.steps.filter(text => /^(Linked|Cited|Accepted|Guessed a category for 5|Added)/.test(text)).length, `${key}: ${run.steps.join(" | ")}`).toBe(run.wanted);
    // The farm is a records matter: its run sorts the money and adds a date, and says what is coming due
    expect(run.reply, key).toContain(key === "farm" ? "Coming due:" : "Due next:");
    expect(run.reply, key).toContain("What I changed");
    expect(await state(), key).not.toBe(before);
    await undo.click();
    await expect(chat, key).toContainText("Undone. The case is as it was before the run.");
    expect(await state(), key).toBe(before);
  }
  await page.locator("#demoCasePick").selectOption("piper");
  await expect(page.locator("#demoAgentRunBtn")).toBeVisible();

  // Things that need SuperSuit running on a computer say so in the demo, instead of failing
  await page.evaluate(() => { checkBadRedactions(); });
  const notHere = page.locator("dialog.app-dialog[open]");
  await expect(notHere).toContainText("Not in the demo");
  await expect(notHere).toContainText("The redaction check runs in a Free Law Project service");
  await notHere.getByRole("button", { name: "OK" }).click();
  // Anything that asks the server is answered in the page with the reason, not "HTTP 404"
  expect(await page.evaluate(async () => { const res = await fetch("/api/judge/opinions?judge=x"); return [res.status, (await res.json()).error]; }))
    .toEqual([503, "This part needs SuperSuit running on your own computer. The demo runs only in this browser tab."]);
  expect(await page.evaluate(async () => (await fetch(location.href)).ok), "the page's own files still load").toBe(true);
  await page.evaluate(() => { openPlugins(); });
  await expect(page.locator(".plugins-panel")).toContainText("the demo, which runs only in this browser tab, has none");
  // On a phone the banner's buttons wrap; nothing runs off the side
  const wide = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => [...document.querySelectorAll("#demoBanner .btn, #demoBanner select")].filter(el => el.offsetParent).every(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.height >= 32 && r.width >= 100; }))).toBe(true);
  await page.setViewportSize(wide);
  const keys = await page.evaluate(() => Object.keys(DEMO_CASES));
  expect(keys.length).toBeGreaterThanOrEqual(5);
  for (const key of keys) {
    await page.goto(`${base}/SuperSuit/demo/?case=${key}`);
    await page.waitForFunction(() => window.caseStateLoaded === true);
    await expect(page.locator(".deadline-row, .deadlines-list li, #deadlinesPanel tr").first()).toBeAttached({ timeout: 10_000 }).catch(() => {});
    const seen = await page.evaluate(() => {
      const text = document.querySelector("main, #workspace, body").innerText;
      const latest = Math.max(...[...JSON.stringify(caseData).matchAll(/(20\d\d)-(\d\d)-(\d\d)/g)].map(m => Date.UTC(+m[1], +m[2] - 1, +m[3])).filter(t => t <= Date.now()));   // a hearing ahead doesn't count
      return {
        overdue: (text.match(/overdue/gi) || []).length,
        dueSoon: /due in \d+ days?/.test(text),
        daysAgo: Math.round((Date.now() - latest) / 86400000),
        placeholders: CaseDocs.exhibits(caseData).filter(e => /^Imported document/.test(e.description || "") || !e.relevance).map(e => e.id)
      };
    });
    expect(seen, key).toEqual({ overdue: 0, dueSoon: true, daysAgo: expect.any(Number), placeholders: [] });
    expect(seen.daysAgo, key).toBeGreaterThanOrEqual(8);
    expect(seen.daysAgo, key).toBeLessThanOrEqual(17);
  }
  // The banner starts the tour, the same one the Tour button starts
  await page.locator("#demoBanner .demo-banner-tour").click();
  await expect(page.locator(".guided-tour-bubble")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".guided-tour-bubble")).toHaveCount(0);
  // The banner's list switches cases, keeps the address in step, and follows the Demos menu
  const pick = page.locator("#demoCasePick");
  await expect(pick).toHaveValue(keys[keys.length - 1]);
  await pick.selectOption("jack");
  await expect.poll(() => page.evaluate(() => caseData.caseInfo.defendant)).toBe("Jack Hill");
  expect(new URL(page.url()).searchParams.get("case")).toBe("jack");
  expect(await page.evaluate(() => /overdue/i.test(document.body.innerText))).toBe(false);
  await page.evaluate(() => loadSampleMatter("pigs"));
  await expect(pick).toHaveValue("pigs");
  // On a phone the banner is short, and its list is big enough to tap
  await page.setViewportSize({ width: 390, height: 800 });
  const banner = await page.locator("#demoBanner").boundingBox();
  // (a line of text, the case list, and one row for Watch the agent work and Get SuperSuit)
  expect(banner.height).toBeLessThan(140);
  expect((await pick.boundingBox()).height).toBeGreaterThanOrEqual(32);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  // Switching cases from the Demos menu gives current dates too
  await page.evaluate(() => loadSampleMatter("goldilocks"));
  expect(await page.evaluate(() => /overdue/i.test(document.body.innerText))).toBe(false);
  expect(errors.filter(e => !/404|Failed to load resource/.test(e))).toEqual([]);
  await context.close();
});

test("a plain build, each module its own file, opens the same demo", async ({ browser }) => {
  const context = await browser.newContext();
  await routeExternal(context);
  const page = await context.newPage();
  const errors = [];
  collectErrors(page, errors);
  let modules = 0;
  page.on("request", r => { if (/\/plain\/SuperSuit\/demo\/modules\//.test(r.url())) modules++; });
  await page.goto(`${base}/plain/SuperSuit/demo/?case=jack`);
  await page.waitForFunction(() => window.caseStateLoaded === true);
  expect(modules).toBeGreaterThan(1000);
  expect(await page.evaluate(() => [window.STATIC_DEMO, caseData.caseInfo.defendant])).toEqual([true, "Jack Hill"]);
  expect(errors.filter(e => !/404|Failed to load resource/.test(e))).toEqual([]);
  await context.close();
});
