// Every window a menu item opens, on a filled case: it opens with no error, shows no "undefined", "NaN" or
// "[object Object]", and every field in it has a name a screen reader can say. On a phone-sized screen nothing in
// the window runs off the side. One sweep over all of them, so a new window is covered the day it gets a menu item.
const { test, expect, openApp } = require("./helpers");

// Items that leave the page, start a new case, print or open another browser window
const SKIP = /^(signOut|logout|startEmptyCase|newCase|deleteCase|printCase|exportCase|downloadCase|importCase|openCaseChannel|openPresentation|startPresentation|restartServer|print)/i;

async function sweep(page, check, after) {
  if (!after) await openApp(page);
  await page.evaluate(() => { caseData = JSON.parse(JSON.stringify(DemoCases.DEMO_CASES.pigs.data)); saveCaseState(); renderAll(); });
  await page.waitForTimeout(500);
  const calls = (await page.evaluate(() => [...new Set([...document.querySelectorAll("button.menu-item[onclick]")].map(b => b.getAttribute("onclick")))].filter(c => /^[a-zA-Z]+\(\)$/.test(c)))).filter(c => !SKIP.test(c));
  const found = [];
  for (const call of calls) {
    await page.evaluate(c => { try { const r = window[c.replace("()", "")](); if (r && r.catch) r.catch(e => console.error(`${c} rejected: ${e && e.message}`)); } catch (e) { console.error(`${c} threw: ${e.message}`); } }, call);
    await page.waitForTimeout(250);
    const bad = await page.evaluate(check);
    if (bad && bad.length) found.push(`${call}: ${bad.join("; ")}`);
    if (after) found.push(...await after(call));
    for (let i = 0; i < 4; i++) { if (!(await page.evaluate(() => document.querySelectorAll("dialog[open]").length))) break; await page.keyboard.press("Escape"); await page.waitForTimeout(50); }
    await page.evaluate(() => document.querySelectorAll("dialog[open]").forEach(d => { try { d.close(); } catch { /* already closed */ } }));
  }
  return { calls, found };
}

test("every menu window opens clean on a filled case, with every field named", async ({ page }) => {
  test.setTimeout(600_000);
  const { calls, found } = await sweep(page, () => {
    const ds = [...document.querySelectorAll("dialog[open]")], d = ds[ds.length - 1];
    if (!d) return [];
    const out = [];
    const odd = (d.innerText || "").match(/\bundefined\b|\bNaN\b|\[object Object\]|Invalid Date/g);
    if (odd) out.push(`shows "${[...new Set(odd)].join('", "')}"`);
    const named = el => el.closest("label") || el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.title || (el.id && d.querySelector(`label[for="${CSS.escape(el.id)}"]`));
    const unnamed = [...d.querySelectorAll("input:not([type=hidden]), select, textarea")].filter(el => el.offsetParent && !named(el));
    if (unnamed.length) out.push(`${unnamed.length} field${unnamed.length === 1 ? "" : "s"} with no name: ${unnamed.slice(0, 4).map(el => `<${el.tagName.toLowerCase()} ${[...el.attributes].filter(a => a.name !== "value").map(a => `${a.name}="${a.value.slice(0, 30)}"`).join(" ")}>`).join(" ")}`);
    return out;
  });
  expect(calls.length).toBeGreaterThan(300);
  expect(found).toEqual([]);
  // the fixture also fails the test on any page error or console error along the way
});

test("on a phone, no menu window runs off the side of the screen", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 390, height: 800 });
  const { found } = await sweep(page, () => {
    const ds = [...document.querySelectorAll("dialog[open]")], d = ds[ds.length - 1];
    if (!d) return [];
    const out = [];
    const r = d.getBoundingClientRect();
    if (r.right > window.innerWidth + 2 || r.left < -2) out.push(`the window is ${Math.round(r.width)}px wide at ${Math.round(r.left)}`);
    // inside something that scrolls sideways (a wide table) is fine
    const scrolls = el => { for (let p = el.parentElement; p && p !== d.parentElement; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if ((o === "auto" || o === "scroll" || o === "hidden") && p !== d) return true; } return false; };
    const wide = [...d.querySelectorAll("*")].filter(el => { const b = el.getBoundingClientRect(); return b.width > 0 && b.right > window.innerWidth + 2 && !scrolls(el); });
    if (wide.length) out.push(`runs off the side: ${wide.slice(0, 3).map(el => `<${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 40)}">`).join(" ")}`);
    return out;
  });
  expect(found).toEqual([]);
});

// With no AI model and offline mode on (#1423): every window still opens clean, none is a dead end (says it needs a
// model and offers nothing to do by hand), and opening one doesn't reach for a host outside this computer
test("with the AI off and offline, no menu window is a dead end or reaches outside", async ({ page }) => {
  test.setTimeout(600_000);
  const outside = [];
  // The page libraries (the PDF reader, the map's code) still come from their CDNs the first time they are needed;
  // keeping copies with the app is its own decision (#93), so those two hosts are not counted here
  page.on("request", r => { const u = r.url(); if (/^https?:\/\//.test(u) && !/^https?:\/\/(127\.0\.0\.1|localhost|cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net)[:/]/.test(u)) outside.push(u); });
  await openApp(page);
  expect(await page.evaluate(() => setOfflineMode(true))).toBe(true);
  try {
    expect(await page.evaluate(() => window.aiAvailable)).toBeFalsy();
    let seen = 0;
    const { found } = await sweep(page, () => {
      const ds = [...document.querySelectorAll("dialog[open]")], d = ds[ds.length - 1];
      if (!d) return [];
      const text = d.innerText || "";
      if (!/needs an AI model|No AI model is connected|AI isn't set up|needs the internet|while offline/i.test(text)) return [];
      // something a person can do here by hand: a field, or a button that isn't Close, Cancel or a way to settings
      const byHand = [...d.querySelectorAll("input:not([type=hidden]), select, textarea, button, a[href], label:has(input[type=file])")].filter(el => el.offsetParent && !el.disabled && !/^(close|cancel|done|ok|open ai settings|ai settings|×|✕)$/i.test((el.innerText || el.getAttribute("aria-label") || "").trim()));
      return byHand.length ? [] : ["a dead end: it needs a model or the internet and offers nothing to do by hand"];
    }, async call => { const now = outside.slice(seen); seen = outside.length; return now.length ? [`${call} reached outside: ${[...new Set(now.map(u => new URL(u).host))].join(", ")}`] : []; });
    expect(found).toEqual([]);
  } finally {
    await page.evaluate(() => setOfflineMode(false));
  }
});
