// Very large case benchmark (not part of the regular suites; run by hand):
//   E2E_PORT=9600 npx playwright test -c test/stress
// Builds a case of 500 exhibits × 10 pages (5,000 pages of OCR text), 1,500 chronology entries, 600 discovery
// requests, 200 people and a full case board, then times what a person does: open it, re-render after an
// edit, save, search, build the AI's case context, and open the case board. Prints a table and writes
// test/stress/results.json.
const { test, openApp } = require("../e2e/helpers");
const fs = require("fs");
const path = require("path");

const WORDS = "the defendant plaintiff invoice payment roof contract notice repair damage leak insurance adjuster email letter agreed refused delivered inspected warranty county court deposit receipt photo text message".split(" ");

test("very large case", async ({ page }) => {
  test.setTimeout(900_000);
  page.on("pageerror", e => console.log("pageerror:", e.message));
  await openApp(page);

  const r = await page.evaluate(async WORDS => {
    const out = {};
    const time = async (name, fn) => { const t = performance.now(); const v = await fn(); out[name] = Math.round(performance.now() - t); return v; };
    let seed = 7;
    const rnd = n => { seed = (seed * 16807) % 2147483647; return seed % n; };
    const text = n => Array.from({ length: n }, () => WORDS[rnd(WORDS.length)]).join(" ");
    const cv = document.createElement("canvas"); cv.width = 300; cv.height = 400;
    const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 300, 400); g.fillStyle = "#000"; g.fillText("page", 20, 40);
    const image = cv.toDataURL("image/jpeg", 0.5);

    startEmptyCase();
    caseData.documents = Array.from({ length: 500 }, (_, e) => ({
      id: `Exhibit ${e + 1}`, userDescription: `Exhibit ${e + 1}: ${text(8)}`, tags: ["Evidence", `tag${e % 20}`],
      pages: Array.from({ length: 10 }, (_, p) => ({ imageBase64: image, rawText: `Exhibit ${e + 1} page ${p + 1}. ` + text(260), sourceFile: `file${e}.pdf` }))
    }));
    caseData.timeline = Array.from({ length: 1500 }, (_, i) => ({ date: `2025-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`, event: `Event ${i}: ${text(30)} #[Exhibit ${1 + (i % 500)}, Pg ${1 + (i % 10)}]`, response: i % 3 ? "" : "Denied.", status: i % 3 ? "Pending" : "Denied", servedBy: i % 2 ? "PLAINTIFF" : "DEFENDANT" }));
    caseData.interrogatories = Array.from({ length: 300 }, (_, i) => ({ text: `Interrogatory ${i + 1}: ${text(25)}`, response: i % 2 ? text(40) : "", status: i % 2 ? "Answered" : "Pending", servedBy: i % 2 ? "PLAINTIFF" : "DEFENDANT" }));
    caseData.documentRequests = Array.from({ length: 300 }, (_, i) => ({ text: `Request ${i + 1}: ${text(20)}`, response: i % 2 ? text(30) : "", status: i % 2 ? "Answered" : "Pending", servedBy: i % 2 ? "PLAINTIFF" : "DEFENDANT" }));
    caseData.people = Array.from({ length: 200 }, (_, i) => ({ id: `p${i}`, name: `Person ${i}`, role: "witness", notes: text(20) }));
    caseData.chatMessages = Array.from({ length: 300 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: text(60), timestamp: new Date().toISOString() }));
    out.textMB = +(caseData.documents.reduce((n, d) => n + d.pages.reduce((m, p) => m + p.rawText.length, 0), 0) / 1e6).toFixed(1);

    await time("normalize", () => normalizeCaseData());
    await time("firstRender", () => { renderAllNow(); document.body.offsetHeight; });
    // Each panel's share of a render
    const panels = ["syncRoleUI", "renderMatterHeader", "renderDocumentList", "renderClerkDocs", "renderClerkCalendar", "renderNextSteps", "renderActionItems", "renderDeadlines", "renderCaseInfo", "renderTimeline", "renderCounts", "renderRelief", "renderDiscovery", "renderDrafts", "renderWorkspaceTabs", "renderCaseChat", "applyAiAvailability", "updateCaseHash"];
    out.panels = {};
    for (const p of panels) { if (typeof window[p] !== "function") continue; const t = performance.now(); window[p](); out.panels[p] = Math.round(performance.now() - t); }
    await time("rerenderAfterEdit", () => { caseData.timeline[5].event += " edited"; renderAllNow(); document.body.offsetHeight; });
    await time("save", async () => { clearTimeout(saveCaseTimer); await writeCaseToBrowser(); });
    await time("searchFirst", () => CaseSearch.search(caseData, "warranty adjuster"));
    await time("searchAgain", () => CaseSearch.search(caseData, "roof leak"));
    const ctx = await time("chatContext", () => buildCaseChatContext());
    out.chatContextKB = Math.round(ctx.length / 1024);
    await time("caseHash", () => updateCaseHash());
    // A full board: 300 facts, 150 exhibits and 600 links between them
    const cards = [];
    for (let i = 1; i <= 300; i++) cards.push(CaseBoard.cardForRef(caseData, `Fact ${i}`).card);
    for (let i = 1; i <= 150; i++) cards.push(CaseBoard.cardForRef(caseData, `Exhibit ${i}`).card);
    for (let i = 0; i < 600; i++) CaseBoard.connect(caseData, cards[i % 300].id, cards[300 + (i * 7) % 150].id, "supports");
    await time("boardOpen", () => { openCaseBoard(); document.body.offsetHeight; });
    await time("boardRender", () => { renderCaseBoard(); document.body.offsetHeight; });
    out.boardCards = CaseBoard.boardOf(caseData).cards.length;
    if (typeof closeCaseBoard === "function") closeCaseBoard();
    out.heapMB = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null;
    out.domNodes = document.getElementsByTagName("*").length;
    return out;
  }, WORDS);

  // Where a re-render's time goes: a CPU profile, self time by function
  if (process.env.STRESS_PROFILE) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
    await cdp.send("Profiler.start");
    // STRESS_PROFILE=board profiles the case board; anything else, the main page
    await page.evaluate(board => {
      if (board) openCaseBoard();
      for (let i = 0; i < 3; i++) { if (board) renderCaseBoard(); else { caseData.timeline[5].event += "x"; renderAllNow(); } document.body.offsetHeight; }
    }, process.env.STRESS_PROFILE === "board");
    const { profile } = await cdp.send("Profiler.stop");
    const self = new Map();
    const byId = new Map(profile.nodes.map(n => [n.id, n]));
    const dt = profile.timeDeltas;
    profile.samples.forEach((id, i) => { const n = byId.get(id); const f = n.callFrame; const k = `${f.functionName || "(anon)"} ${f.url.split("/").pop()}:${f.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0)); });
    r.profileTop = [...self].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, us]) => `${Math.round(us / 3000)}ms ${k}`);
  }
  console.log(JSON.stringify(r, null, 2));
  fs.writeFileSync(path.join(__dirname, "results.json"), JSON.stringify(r, null, 2));
});
