// By default the app loads each module as its own file (easy to develop and debug); joining them is opt-in with
// OPENCASE_BUNDLE=1 (modules/app-bundle.js, covered by test/app-bundle.test.js).
const { test, expect, openApp } = require("./helpers");

test("by default the browser loads the modules one by one", async ({ page }) => {
  const loaded = [];
  page.on("request", r => loaded.push(new URL(r.url()).pathname));
  await openApp(page);
  expect(loaded).toContain("/modules/esc.js");
  const check = await page.evaluate(async () => ({
    main: (await (await fetch("/main.js")).text()).includes("from './modules/index.js'"),
    map: (await fetch("/main.js.map")).status,
  }));
  expect(check).toEqual({ main: true, map: 404 });
});
