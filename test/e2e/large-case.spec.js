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
    return { timeline, used, people, map, points, notebook, gaps };
  });
  // Before: the chronology about 6 s (the "Used in" badge re-read every draft for each fact), People about 6 s, the
  // map about 10 s (the label list was rebuilt for every citation), and the trial notebook over three minutes.
  expect(r.used).toBeGreaterThan(100);
  expect(r.points[0]).toBeGreaterThan(100);
  expect(r.gaps).toBeGreaterThan(0);
  expect(r.timeline).toBeLessThan(2500);
  expect(r.people).toBeLessThan(3000);
  expect(r.map).toBeLessThan(2000);
  expect(r.notebook).toBeLessThan(8000);
});
