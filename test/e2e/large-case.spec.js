// Large cases (issue #179): a 2,000-page case renders quickly, page cards and thumbnails are drawn as they near
// the screen, and jumping to a page far down the list still finds it.
const { test, expect, openApp } = require("./helpers");

test("a 2,000-page case renders quickly and draws pages as they near the screen", async ({ page }) => {
  test.setTimeout(180_000);
  await openApp(page);
  const r = await page.evaluate(() => {
    const cv = document.createElement("canvas"); cv.width = 300; cv.height = 400;
    const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, 300, 400); g.fillStyle = "#000"; g.fillText("page", 20, 40);
    const image = cv.toDataURL("image/jpeg", 0.5);
    startEmptyCase();
    caseData.documents = Array.from({ length: 250 }, (_, e) => ({
      id: `Exhibit ${e + 1}`, userDescription: `Exhibit number ${e + 1}`, tags: ["Evidence"],
      pages: Array.from({ length: 8 }, (_, p) => ({ imageBase64: image, rawText: `Exhibit ${e + 1} page ${p + 1}`, sourceFile: `file${e}.pdf` }))
    }));
    caseData.timeline = Array.from({ length: 400 }, (_, i) => ({ date: "2026-01-01", event: `Event ${i}`, response: "", status: "Pending", servedBy: "PLAINTIFF" }));
    normalizeCaseData();
    renderAllNow();
    const t = performance.now();
    renderAllNow();
    document.body.offsetHeight; // include the layout
    return {
      ms: Math.round(performance.now() - t),
      pageCards: document.querySelectorAll("#documentList .page-card").length,
      withSrc: [...document.querySelectorAll("#documentList img[data-page-img]")].filter(i => i.getAttribute("src")).length
    };
  });
  // About 2.4 s before the change; a generous budget so slower CI machines pass
  expect(r.ms).toBeLessThan(1500);
  expect(r.pageCards).toBeLessThan(2000 / 4);
  expect(r.withSrc).toBeLessThan(200);

  // The first exhibit is on screen: its pages and thumbnails fill in
  const first = page.locator('#documentList .exhibit-card[data-ref-index="0"]');
  await expect(first.locator(".page-card")).toHaveCount(8);
  await expect(first.locator("img[data-page-img]").first()).toHaveAttribute("src", /^blob:/);

  // Jumping to a page far down the list draws that exhibit's pages and shows the page
  await page.evaluate(() => goToExhibitRef("Exhibit 200, Pg 5"));
  const target = page.locator('#documentList .exhibit-card[data-ref-index="199"] .page-card[data-ref-page="4"]');
  await expect(target).toBeInViewport();
  await expect(target.locator("img")).toHaveAttribute("src", /^blob:/);
});

test("a very large case board draws quickly and the agent's starting context stays model-sized", async ({ page }) => {
  test.setTimeout(180_000);
  await openApp(page);
  const r = await page.evaluate(() => {
    startEmptyCase();
    caseData.documents = Array.from({ length: 200 }, (_, e) => ({ id: `Exhibit ${e + 1}`, userDescription: `Exhibit number ${e + 1}`, tags: ["Evidence"], pages: [{ rawText: `Exhibit ${e + 1}` }] }));
    caseData.timeline = Array.from({ length: 1500 }, (_, i) => ({ date: "2026-01-01", event: `Fact ${i + 1}: the adjuster inspected the roof and wrote a report about the leak ${"word ".repeat(30)}`, status: "Pending" }));
    normalizeCaseData();
    const cards = [];
    for (let i = 1; i <= 300; i++) cards.push(CaseBoard.cardForRef(caseData, `Fact ${i}`).card);
    for (let i = 1; i <= 150; i++) cards.push(CaseBoard.cardForRef(caseData, `Exhibit ${i}`).card);
    for (let i = 0; i < 600; i++) CaseBoard.connect(caseData, cards[i % 300].id, cards[300 + (i * 7) % 150].id, "supports");
    openCaseBoard();
    const t = performance.now();
    renderCaseBoard();
    document.body.offsetHeight;
    const ms = Math.round(performance.now() - t);
    closeCaseBoard();
    const ctx = buildCaseChatContext();
    return { ms, ctx: ctx.length, note: /more facts not shown/.test(ctx) };
  });
  // About 4.8 s before the change (the card catalog was rebuilt for every card)
  expect(r.ms).toBeLessThan(1500);
  // 1,500 facts would be about 250 KB; the summary keeps to its budget and points the agent at read_case_items
  expect(r.ctx).toBeLessThan(50_000);
  expect(r.note).toBe(true);
});

test("a case in the middle of discovery: the chronology, People, the map and the trial notebook stay quick", async ({ page }) => {
  test.setTimeout(240_000);
  await openApp(page);
  const r = await page.evaluate(async () => {
    const word = "lease notice payment repair invoice letter email inspection damage deposit contractor estimate photograph meeting delivery signature".split(" ");
    const pick = (i, n) => Array.from({ length: n }, (_, k) => word[(i * 7 + k * 13) % word.length]).join(" ");
    startEmptyCase();
    caseData.documents = Array.from({ length: 200 }, (_, e) => ({
      id: `Exhibit ${e + 1}`, userDescription: `${pick(e, 3)}`, tags: ["Evidence"],
      pages: Array.from({ length: 5 }, (_, p) => ({ rawText: `Exhibit ${e + 1} page ${p + 1}. ` + Array.from({ length: 30 }, (_, k) => `Person ${(e + k) % 40} sent the ${pick(e + k, 3)} to Person ${(e + k + 7) % 40}.`).join(" ") }))
    }));
    caseData.timeline = Array.from({ length: 1200 }, (_, i) => ({ date: "2026-01-01", servedBy: "PLAINTIFF", status: i % 2 ? "Admitted" : "Denied", response: "", location: i % 10 ? "" : "33.75, -84.39",
      event: `Person ${i % 40} sent the ${pick(i, 4)} to Person ${(i + 7) % 40} about the ${pick(i + 3, 3)}. #[Exhibit ${1 + i % 200}, Pg ${1 + i % 5}]` }));
    caseData.drafts = Array.from({ length: 20 }, (_, d) => ({ id: `doc-${d}`, type: "motion", title: `Motion ${d + 1}`,
      html: Array.from({ length: 50 }, (_, k) => `<p>${k + 1}. Person ${(d * 50 + k) % 40} sent the ${pick(d * 50 + k, 4)} to Person ${(d * 50 + k + 7) % 40} about the ${pick(d * 50 + k + 3, 3)}.</p>`).join("") }));
    for (let i = 0; i < 40; i++) People.add(caseData, { name: `Person ${i}`, role: "Witness" });
    normalizeCaseData();
    renderAllNow();
    const time = fn => { const t = performance.now(); const v = fn(); return [Math.round(performance.now() - t), v]; };
    const [timeline] = time(() => { renderTimeline(); document.body.offsetHeight; });
    const used = document.querySelectorAll("#timelineList .badge-used, .badge-used").length;
    const [people] = time(() => People.list(caseData).forEach(p => People.mentions(caseData, p)));
    const [map, points] = time(() => [CaseMap.points(caseData).length, CaseMap.mismatches(caseData).length]);
    const [notebook, gaps] = time(() => TrialNotebook.build(caseData, {}).gaps.length);
    // What the agent's read tools send back
    const tl = await executeChatTool("get_timeline", {});
    const tl2 = await executeChatTool("get_timeline", { from: 61, limit: 10 });
    const tlq = await executeChatTool("get_timeline", { query: "person 12 sent", status: "admitted" });
    const ppl = await executeChatTool("get_people", {});
    const one = await executeChatTool("get_people", { name: "Person 12" });
    const sent = ToolRouter.clipResult(ppl);
    const agent = { tlEvents: tl.events.length, tlMore: tl.more, tl2First: tl2.events[0].number, tl2Len: tl2.events.length, tlq: [tlq.matched, tlq.events.every(e => /person/i.test(e.event) && /12/.test(e.event) && /sent/.test(e.event) && e.status === "Admitted")],
      pplSize: JSON.stringify(ppl).length, one: [one.people.length, one.people[0].name, one.people[0].mentionedIn.exhibits.length], sentOk: (() => { try { return JSON.parse(sent).people.length; } catch { return -1; } })(), sentSize: sent.length,
      nobody: (await executeChatTool("get_people", { name: "Nobody Here" })).error };

    // Find response started on 300 facts at once, as the night shift does, then stopped
    let draws = 0;
    const real = window.renderTimeline;
    window.renderTimeline = function () { draws++; return real.apply(this, arguments); };
    const [queue] = time(() => { for (let i = 0; i < 300; i++) findItemResponse("timeline", i); });
    const queued = document.querySelectorAll("#timelineList .find-response-status, .rf-status, .find-response").length;
    agentPool.stopGroup("find-response");
    await new Promise(r => setTimeout(r, 1500));
    window.renderTimeline = real;
    return { timeline, used, people, map, points, notebook, gaps, queue, draws, queued, agent };
  });
  // The chronology comes a page at a time (it was 1,200 facts in one answer, cut off after the first 50), and the
  // people list fits in what a model is sent (it was half a megabyte)
  expect(r.agent.tlEvents).toBe(60);
  expect(r.agent.tlMore).toMatch(/^1140 more facts: call get_timeline again with from: 61/);
  expect([r.agent.tl2First, r.agent.tl2Len]).toEqual([61, 10]);
  expect(r.agent.tlq[0]).toBeGreaterThan(0);
  expect(r.agent.tlq[1]).toBe(true);
  expect(r.agent.pplSize).toBeLessThan(60_000);
  expect(r.agent.one[0]).toBe(1);
  expect(r.agent.one[1]).toBe("Person 12");
  expect(r.agent.one[2]).toBeGreaterThan(20);
  expect(r.agent.sentOk).toBeGreaterThan(0);
  expect(r.agent.sentSize).toBeLessThan(15_000);
  expect(r.agent.nobody).toMatch(/No one called "Nobody Here"/);
  // About 300 draws of the whole chronology before (over a minute with the tab frozen); a handful now
  expect(r.queue).toBeLessThan(4000);
  expect(r.draws).toBeLessThan(40);
  // Before: the chronology about 6 s (the "Used in" badge re-read every draft for each fact), People about 6 s, the
  // map about 10 s (the label list was rebuilt for every citation), and the trial notebook over three minutes.
  expect(r.used).toBeGreaterThan(100);
  expect(r.points[0]).toBeGreaterThan(100);
  expect(r.gaps).toBeGreaterThan(0);
  expect(r.timeline).toBeLessThan(2500);
  expect(r.people).toBeLessThan(2000);
  expect(r.map).toBeLessThan(2000);
  expect(r.notebook).toBeLessThan(5000);
});

// #1331: the read tools that list things send a page a model can take in, and the model can ask for the rest
test("a case in the middle of discovery: the agent's long lists come a page at a time, to the end", async ({ page }) => {
  test.setTimeout(240_000);
  await openApp(page);
  const r = await page.evaluate(async () => {
    const word = "lease notice payment repair invoice letter email inspection damage deposit contractor estimate photograph meeting delivery signature".split(" ");
    const pick = (i, n) => Array.from({ length: n }, (_, k) => word[(i * 7 + k * 13) % word.length]).join(" ");
    startEmptyCase();
    caseData.documents = Array.from({ length: 220 }, (_, e) => ({
      id: `Exhibit ${e + 1}`, userDescription: `${pick(e, 3)}`, tags: ["Evidence"],
      pages: Array.from({ length: 3 }, (_, p) => ({ rawText: `Exhibit ${e + 1} page ${p + 1}. ` + Array.from({ length: 12 }, (_, k) => `Person ${(e + k) % 40} sent the ${pick(e + k, 3)} to Person ${(e + k + 7) % 40}.`).join(" ") }))
    }));
    caseData.timeline = Array.from({ length: 900 }, (_, i) => ({ date: "2026-01-01", servedBy: "PLAINTIFF", status: i % 2 ? "Admitted" : "Denied", response: "",
      event: `Person ${i % 40} sent the ${pick(i, 4)} to Person ${(i + 7) % 40} about the ${pick(i + 3, 3)}. #[Exhibit ${1 + i % 220}, Pg ${1 + i % 3}]` }));
    const requests = (kind, n) => Array.from({ length: n }, (_, i) => ({ id: `${kind}-${i}`, servedBy: "PLAINTIFF", status: i % 3 ? "Answered" : "Pending",
      text: `${kind === "rfa" ? "Admit that" : "State"} the ${pick(i, 4)} of Person ${i % 40} concerning the ${pick(i + 5, 3)}.`, response: i % 3 ? `Objection, vague. Subject to that, ${pick(i + 2, 6)}.` : "" }));
    caseData.interrogatories = requests("int", 150);
    caseData.documentRequests = requests("rfp", 150);
    for (let i = 0; i < 40; i++) People.add(caseData, { name: `Person ${i}`, role: "Witness" });
    normalizeCaseData();
    renderAllNow();

    const out = {};
    // As the chat runs a registered tool: reading only, so nothing may claim an edit
    const tool = async (name, args) => (await AgentTools.call(name, args, { run: { mode: "agent" }, caseData, subagent: null, inPool: false, claimEdit: () => "Reading only", fail: error => ({ result: { error } }) })).result;
    const walk = async (name, args, rowsOf) => {
      let from = 1, pages = 0, biggest = 0, rows = 0, first = null, cut = false;
      for (;;) {
        const res = await tool(name, { ...args, from });
        const text = JSON.stringify(res);
        if (!first) first = res;
        biggest = Math.max(biggest, text.length);
        cut = cut || text.length > 14000 || /"cut":/.test(text);
        try { rows += rowsOf(res); } catch (e) { throw new Error(`${name} from ${from}: ${e.message}: ${text.slice(0, 300)}`); }
        pages++;
        const more = text.match(/from: (\d+)/);
        if (!more || Number(more[1]) <= from || pages > 120) break;
        from = Number(more[1]);
      }
      out[name] = { pages, biggest, rows, cut, error: first && first.error || "" };
      return first;
    };
    const d = await walk("list_deficiencies", {}, x => x.rows.length);
    out.list_deficiencies.total = d.total;
    out.list_deficiencies.ratings = Object.values(d.ratings).reduce((a, b) => a + b, 0);
    const evasive = await tool("list_deficiencies", { query: "person 12", limit: 5 });
    out.defQuery = [evasive.matched > 0, evasive.rows.length <= 5, evasive.rows.every(x => ["person", "12"].every(w => JSON.stringify(x).toLowerCase().includes(w)))];
    const docs = await walk("list_documents", {}, x => x.documents.length);
    out.list_documents.total = docs.total;
    const dq = await tool("list_documents", { query: "exhibit 117" });
    out.docQuery = [dq.matched, dq.documents.map(x => x.ref)];
    const ef = await walk("exhibit_foundation", {}, x => x.exhibits.length);
    out.exhibit_foundation.total = ef.total;
    const st = await walk("list_stipulations", {}, x => x.suggestions.length);
    out.list_stipulations.total = st.suggestionsPage.total;
    const sj = await walk("need_more_discovery", {}, x => x.ourRequests.length);
    out.need_more_discovery.total = sj.ourRequestsPage.total;
    const tn = await walk("trial_notebook", {}, x => x.gaps.length);
    out.trial_notebook.total = tn.gapCount;
    const sof = await walk("draft_statement_of_facts", { preview: true }, x => String(x.text || x).split(/\n\n/).length);
    out.draft_statement_of_facts.total = sof.total;
    await walk("check_exhibit_list", { list: "ours" }, x => x.ours.length);
    out.check_exhibit_list.total = (await tool("check_exhibit_list", {})).counts.ours;
    out.gapsFirst = (await tool("check_exhibit_list", {})).showing;
    await walk("small_claims_status", { part: "statement" }, x => x.statement.split("\n").length);
    const sc = await tool("small_claims_status", {});
    out.smallOverview = [JSON.stringify(sc).length, !!sc.statementMore];
    return out;
  });
  for (const name of ["list_deficiencies", "list_documents", "exhibit_foundation", "list_stipulations", "need_more_discovery", "trial_notebook", "draft_statement_of_facts", "check_exhibit_list", "small_claims_status"]) {
    expect(r[name].error, name).toBe("");
    expect(r[name].cut, `${name}: a page is over 14,000 characters or was cut (${r[name].biggest})`).toBe(false);
    expect(r[name].pages, name).toBeGreaterThan(1);
  }
  // Paging to the end reaches every one, once
  for (const name of ["list_deficiencies", "list_documents", "exhibit_foundation", "list_stipulations", "need_more_discovery", "trial_notebook", "draft_statement_of_facts", "check_exhibit_list"]) expect(r[name].rows, name).toBe(r[name].total);
  // 150 interrogatories, 150 requests for production, and each of the 900 facts is a request for admission
  expect(r.list_deficiencies.total).toBe(1200);
  expect(r.list_deficiencies.ratings).toBe(1200);
  expect(r.list_documents.total).toBe(220);
  expect(r.defQuery).toEqual([true, true, true]);
  expect(r.docQuery).toEqual([1, ["Exhibit 117"]]);
  expect(r.gapsFirst).toBe("gaps");
  expect(r.smallOverview[0]).toBeLessThan(14000);
  expect(r.smallOverview[1]).toBe(true);
});
