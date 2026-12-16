// Rendering must never change the case. A render that writes (an empty list, a default) changes a pop-out window's
// copy, which then saves its older copy over an edit made in the main window (case-windows.js).
const { test, expect, openApp } = require("./helpers");

test("rendering every demo case leaves the case exactly as it was", async ({ page }) => {
  await openApp(page);
  const changed = await page.evaluate(() => {
    const out = [];
    const diff = (a, b, path = "") => {
      if (JSON.stringify(a) === JSON.stringify(b)) return;
      if (a && b && typeof a === "object" && typeof b === "object") {
        new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => diff(a[k], b[k], `${path}.${k}`));
      } else out.push(path || "(root)");
    };
    const cases = { empty: createEmptyCase(), ...Object.fromEntries(Object.entries(DemoCases.DEMO_CASES).map(([id, d]) => [id, d.data])) };
    Object.keys(cases).forEach(id => {
      caseData = JSON.parse(JSON.stringify(cases[id]));
      normalizeCaseData();
      const before = JSON.parse(JSON.stringify(caseData));
      renderAllNow();
      ["case-board", "mock-trial"].forEach(k => { try { CASE_WINDOWS[k] && CASE_WINDOWS[k].render && CASE_WINDOWS[k].render(); } catch { /* not open */ } });
      if (typeof DeadlineRules !== "undefined") DeadlineRules.list(caseData, {});
      renderAllNow();
      const after = JSON.parse(JSON.stringify(caseData));
      delete before.caseHash; delete after.caseHash;   // derived from the rest, left out of the saved fingerprint
      const paths = [];
      const keep = out.length;
      diff(before, after);
      out.splice(keep).forEach(p => paths.push(p));
      if (paths.length) out.push(`${id}: ${paths.slice(0, 8).join(", ")}`);
    });
    return out;
  });
  expect(changed).toEqual([]);
});
