// Every menu window on a large case (#1333). Run with: npx playwright test -c test/stress large-windows
// The case is made up: 1,500 facts, 320 exhibits (1,900 pages), 25 drafts, 60 people and 560 discovery items, about
// what a lawsuit holds in the middle of discovery. Each menu item is pressed in turn. One that keeps the tab busy
// longer than the budget, or throws, fails the run; the slowest ten are listed either way.
// LARGE_BUDGET_MS sets the budget (3000) and LARGE_SHARD the part to run ("2/4").
const { test, expect, openApp } = require("../e2e/helpers");
const fs = require("fs");

const BUDGET_MS = Number(process.env.LARGE_BUDGET_MS) || 3000;
// Not windows: these leave the page, start a download or a recording, or change what the sweep is looking at
const SKIP = /^(signOut|logout|startEmptyCase|newCase|deleteCase|printCase|exportCase|downloadCase|importCase|openCaseChannel|openPresentation|startPresentation|restartServer|print|cycleTheme|startGuidedTour|startRoutineRecording|installApp)/i;

test("every menu window opens on a large case within the time budget", async ({ page }) => {
  test.setTimeout(40 * 60_000);
  const thrown = [];
  page.on("pageerror", e => thrown.push(e.message.slice(0, 200)));
  await openApp(page);

  const made = await page.evaluate(() => {
    const base = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data));
    const words = "lease notice payment repair invoice letter email inspection damage deposit contractor estimate photograph meeting delivery signature account balance transfer statement".split(" ");
    const pick = (i, n = 1) => Array.from({ length: n }, (_, k) => words[(i * 7 + k * 13) % words.length]).join(" ");
    const month = ["January", "March", "June", "October"];
    caseData = base;
    caseData.isSample = false;
    caseData.exhibits = Array.from({ length: 320 }, (_, e) => ({
      id: `Exhibit ${e + 1}`, userDescription: `${pick(e, 3)} dated ${1 + e % 28}/${1 + e % 12}/2025`, tags: e % 5 ? ["Evidence"] : ["Evidence", "Key"],
      pages: Array.from({ length: 6 }, (_, p) => ({ sourceFile: `file-${e}.pdf`, rawText: `Exhibit ${e + 1} page ${p + 1}. ` + Array.from({ length: 40 }, (_, k) =>
        `On ${1 + (e + k) % 28} ${month[(e + k) % 4]} 2025 the ${pick(e + k, 2)} for $${(e * 37 + k * 11) % 5000}.00 was sent by Person ${(e + k) % 60} to Person ${(e + k + 7) % 60} regarding the ${pick(e + p + k, 3)}.`).join(" ") }))
    }));
    caseData.timeline = Array.from({ length: 1500 }, (_, i) => ({ servedBy: i % 3 ? "PLAINTIFF" : "DEFENDANT", date: `${month[i % 4].slice(0, 3)} ${1 + i % 28}, 2025`, status: ["Admitted", "Denied", "Pending", "Objection"][i % 4], response: i % 4 === 1 ? "Denied." : "",
      event: `Person ${i % 60} sent the ${pick(i, 3)} to Person ${(i + 7) % 60} about the ${pick(i + 3, 2)}. #[Exhibit ${1 + i % 320}, Pg ${1 + i % 6}]` }));
    caseData.counts = Array.from({ length: 9 }, (_, i) => ({ ...base.counts[i % base.counts.length], title: `Count ${i + 1}: ${pick(i, 2)}` }));
    const requests = (kind, n) => Array.from({ length: n }, (_, i) => ({ id: `${kind}-${i}`, servedBy: i % 2 ? "PLAINTIFF" : "DEFENDANT", status: i % 3 ? "Answered" : "Pending",
      text: `${kind === "int" ? "State" : kind === "rfp" ? "Produce" : "Admit that"} the ${pick(i, 4)} of Person ${i % 60} concerning ${pick(i + 5, 3)}.`, response: i % 3 ? `Objection, vague. Subject to that, ${pick(i + 2, 6)}.` : "" }));
    caseData.interrogatories = requests("int", 180);
    caseData.documentRequests = requests("rfp", 220);
    caseData.admissions = requests("rfa", 160);
    caseData.drafts = Array.from({ length: 25 }, (_, i) => ({ id: `doc-${i}`, type: "motion", title: `Motion ${i + 1} about the ${pick(i, 2)}`,
      html: `<h2>Motion ${i + 1}</h2>` + Array.from({ length: 60 }, (_, k) => `<p>${k + 1}. Person ${(i * 60 + k) % 60} sent the ${pick(i * 60 + k, 3)} to Person ${(i * 60 + k + 7) % 60} about the ${pick(i * 60 + k + 3, 2)}, as shown in Exhibit ${1 + (i + k) % 320}, Pg 1.</p>`).join("") }));
    normalizeCaseData();
    for (let i = 0; i < 60; i++) People.add(caseData, { name: `Person ${i}`, role: i % 4 ? "Witness" : "Party" });
    renderAllNow();
    const t = performance.now();
    renderAllNow();
    document.body.offsetHeight;
    return { redraw: Math.round(performance.now() - t), size: JSON.stringify(caseData).length };
  });
  expect(made.size).toBeGreaterThan(10_000_000);

  const calls = (await page.evaluate(() => [...new Set([...document.querySelectorAll("button.menu-item[onclick]")].map(b => b.getAttribute("onclick")))].filter(c => /^[a-zA-Z]+\(\)$/.test(c)))).filter(c => !SKIP.test(c));
  expect(calls.length).toBeGreaterThan(150);
  // LARGE_SHARD=2/4 presses every fourth menu item, starting with the second: CI runs the four parts side by side
  const [part, parts] = (process.env.LARGE_SHARD || "1/1").split("/").map(Number);
  const mine = calls.filter((_, i) => i % (parts || 1) === (part || 1) - 1);

  const rows = [{ call: "(redrawing the whole workspace)", ms: made.redraw, error: "" }];
  for (const call of mine) {
    const before = thrown.length;
    if (process.env.LARGE_LOG) fs.appendFileSync(process.env.LARGE_LOG, `> ${call}\n`);
    const r = await page.evaluate(async c => {
      const had = document.querySelectorAll("dialog[open]").length;
      const t0 = performance.now();
      let error = "";
      // The time the tab is busy: the call itself, then whatever it queued before the next frame is drawn
      try { const p = window[c.replace("()", "")](); if (p && p.catch) p.catch(() => {}); } catch (e) { error = String(e && e.message || e).slice(0, 200); }
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const ms = Math.round(performance.now() - t0);
      for (let i = 0; i < 12 && document.querySelectorAll("dialog[open]").length === had; i++) await new Promise(r => setTimeout(r, 50));
      return { ms, error };
    }, call);
    rows.push({ call, ms: r.ms, error: r.error || thrown.slice(before).join(" | ") });
    if (process.env.LARGE_LOG) fs.appendFileSync(process.env.LARGE_LOG, `${r.ms} ${call} ${rows[rows.length - 1].error}\n`);   // progress, when a window hangs the run
    // Close whatever opened, and stop anything it started
    await page.evaluate(() => {
      // Cancel, as Escape would, so a window waiting on its dialog finishes; then close any that stayed
      for (let i = 0; i < 4; i++) [...document.querySelectorAll("dialog[open]")].reverse().forEach(d => { try { d.dispatchEvent(new Event("cancel", { cancelable: true })); d.close(); } catch {} });
      ["closeCaseMap", "closeCaseBoard", "closeMockTrial", "closeLiveTrial"].forEach(f => { try { if (typeof window[f] === "function") window[f](); } catch {} });
    });
  }

  const slowest = rows.slice().sort((a, b) => b.ms - a.ms).slice(0, 10);
  console.log(`\nLarge case: ${rows.length - 1} menu windows, ${(made.size / 1e6).toFixed(1)} MB of case. Slowest ten (budget ${BUDGET_MS} ms):`);
  slowest.forEach(r => console.log(`  ${String(r.ms).padStart(6)} ms  ${r.call}`));
  const errors = rows.filter(r => r.error);
  errors.forEach(r => console.log(`  threw: ${r.call}: ${r.error}`));

  expect(errors.map(r => `${r.call}: ${r.error}`), "windows that threw").toEqual([]);
  expect(rows.filter(r => r.ms > BUDGET_MS).map(r => `${r.call}: ${r.ms} ms`), `windows over ${BUDGET_MS} ms`).toEqual([]);
});
