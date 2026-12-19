// The app arrives as one script and one stylesheet (modules/app-bundle.js), not ~2,100 files, and it still works:
// globals from many modules are there, and a second load is a cheap "not modified".
const { test, expect, openApp, collectErrors } = require("./helpers");

test("the workspace loads from one joined script and stylesheet", async ({ page }) => {
  const errors = [], loaded = [];
  collectErrors(page, errors);
  page.on("request", r => { const u = new URL(r.url()); if (u.origin === new URL(page.url() || "http://x").origin || /^\/(modules|styles)\/|^\/main\.js|^\/style\.css/.test(u.pathname)) loaded.push(u.pathname); });
  await openApp(page);
  expect(loaded.filter(p => /^\/modules\/.*\.js$/.test(p))).toEqual([]);
  expect(loaded.filter(p => /^\/styles\//.test(p))).toEqual([]);
  expect(loaded).toContain("/main.js");
  expect(await page.evaluate(() => [typeof esc, typeof createEmptyCase, typeof AgentTools, typeof renderAll].join())).toBe("function,function,object,function");
  // The joined stylesheet styles the page like the separate files did
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--surface").trim())).not.toBe("");

  // Fetched from the page, so the request carries its sign-in
  const check = await page.evaluate(async () => {
    const res = await fetch("/main.js", { cache: "no-store" });
    const etag = res.headers.get("etag");
    const again = await fetch("/main.js", { cache: "no-store", headers: { "If-None-Match": etag } });
    const map = await (await fetch("/main.js.map")).json();
    return { type: res.headers.get("content-type"), etag: !!etag, again: again.status, esc: map.sources.includes("modules/esc.js") };
  });
  expect(check).toEqual({ type: "application/javascript; charset=utf-8", etag: true, again: 304, esc: true });
  expect(errors).toEqual([]);
});
