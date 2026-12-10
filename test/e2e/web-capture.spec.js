// Web page capture (issue #210): the server fetches a page (following a redirect), adds a screenshot/PDF,
// HTML, WARC and record as one exhibit, the Internet Archive (a stand-in) saves a copy, and Verify re-checks
// every file's SHA-256. Private addresses are refused unless allowed (the tests allow them for the stand-in).
const { test, expect, openApp } = require("./helpers");

const WEB = `http://127.0.0.1:${(Number(process.env.E2E_PORT) || 8799) + 5}`;

test("capture a web page as an exhibit and verify its hashes", async ({ page }) => {
  test.setTimeout(90_000);
  await openApp(page);
  await page.goto("about:blank"); // a fresh load, as the bookmarklet opens a new tab
  await page.goto(`/#capture=${encodeURIComponent(WEB + "/old")}`);
  const dlg = page.locator(".app-dialog", { hasText: "Capture a web page" });
  await expect(dlg.locator(".web-capture-url input")).toHaveValue(`${WEB}/old`);
  await expect(dlg.locator(".web-capture-bookmarklet a")).toHaveAttribute("href", /^javascript:/);
  await dlg.getByRole("button", { name: "Capture" }).click();

  const card = page.locator(".exhibit-card").first();
  await expect(card.locator(".web-capture-meta")).toContainText(`${WEB}/post`, { timeout: 60_000 });
  await expect(card.locator(".web-capture-meta")).toContainText("HTTP 200");
  await expect(card.locator(".web-capture-meta")).toContainText("1 redirect");
  await expect(card.locator(".web-capture-meta a", { hasText: "Internet Archive copy" })).toHaveAttribute("href", /\/web\/20261210120000\//);
  const cap = await page.evaluate(() => CaseDocs.exhibits(caseData)[0].capture);
  expect(cap.title).toBe("Landlord post");
  expect(cap.headers["x-site"]).toBe("stand-in");
  expect(cap.files.map(f => f.name.split(".").pop())).toEqual(["pdf", "png", "html", "warc", "txt"]);
  expect(cap.files.every(f => /^[0-9a-f]{64}$/.test(f.sha256) && f.originalId)).toBe(true);
  expect(await page.evaluate(() => CaseDocs.exhibits(caseData)[0].userDescription)).toContain('("Landlord post")');

  // The WARC and record are the files the server made
  const warc = await page.evaluate(id => fetch(`/api/originals/${id}`).then(r => r.text()), cap.files[3].originalId);
  expect(warc).toContain("WARC-Type: response");
  expect(warc).toContain("No refunds, ever.");
  const record = await page.evaluate(id => fetch(`/api/originals/${id}`).then(r => r.text()), cap.files[4].originalId);
  expect(record).toContain(`Redirects: ${WEB}/old (302)`);
  expect(record).toContain(cap.files[2].sha256);

  await card.getByRole("button", { name: "Verify" }).click();
  const verify = page.locator(".app-dialog", { hasText: "Verify Exhibit 1" });
  await expect(verify).toContainText("Every file matches");
  await expect(verify.locator("li.is-ok")).toHaveCount(5);
  await verify.getByRole("button", { name: "Close" }).click();

  // Bad addresses are refused
  expect(await page.evaluate(() => fetch("/api/capture", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: "file:///etc/passwd" }) }).then(r => r.status))).toBe(400);
});
