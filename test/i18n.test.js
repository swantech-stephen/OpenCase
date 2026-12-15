// Languages (issue #310): the Spanish strings, the template matching, the AI language line and page translation
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const I18n = require("../modules/i18n");
require("../modules/strings-es");
const GuidedStart = require("../modules/guided-start");
const ExplainText = require("../modules/explain-text");
const PageTranslate = require("../modules/page-translate");

test("exact strings and templates translate; unknown text stays as it is", () => {
  assert.strictEqual(I18n.translate("Close", "es"), "Cerrar");
  assert.strictEqual(I18n.translate("Close", "en"), "Close");
  assert.strictEqual(I18n.translate("Smith Jones, LLC", "es"), "Smith Jones, LLC");
  assert.strictEqual(I18n.translate("Answer their 3 requests for admission by May 1, 2099", "es"),
    "Respuesta a sus 3 solicitudes de admisión: vence el 1 de mayo de 2099");
});

test("every piece of text in the page's toolbar and menus has Spanish", () => {
  const html = fs.readFileSync(path.join(__dirname, "../opencase.html"), "utf8");
  const body = html.slice(html.indexOf("<body"), html.indexOf('id="workspace"'));
  const texts = new Set();
  const clean = t => t.replace(/&amp;/g, "&").replace(/&rsquo;|&#39;/g, "'").replace(/&hellip;/g, "…").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  for (const m of body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, "").matchAll(/>([^<>]+)</g)) {
    const t = clean(m[1]);
    if (/[a-z]{2}/i.test(t)) texts.add(t);
  }
  for (const m of body.matchAll(/\s(?:title|aria-label|placeholder)="([^"]+)"/g)) texts.add(clean(m[1]));
  const missing = [...texts].filter(t => I18n.lookup(t, "es") == null);
  assert.deepStrictEqual(missing, []);
});

test("the guided start's notice, sides, steps and tour have Spanish", () => {
  const all = [...GuidedStart.NOTICE, ...GuidedStart.SIDES.flatMap(s => [s.label, s.detail]), ...GuidedStart.STEPS.map(s => s.title),
    ...GuidedStart.TOUR.flatMap(t => [t.title, t.text].filter(Boolean))];
  assert.deepStrictEqual(all.filter(t => I18n.lookup(t, "es") == null), []);
});

test("the AI is told the reader's language, and court papers stay in English", () => {
  assert.strictEqual(I18n.aiLine("en"), "");
  assert.match(I18n.aiLine("es"), /in Spanish/);
  assert.match(I18n.aiLine("es", { papers: true }), /court's language \(English\)/);
  const m = ExplainText.buildMessages("ORDER: respond within 10 days.", { language: "Spanish" });
  assert.match(m.map(x => x.content).join("\n"), /in Spanish/);
});

test("a page translation is kept beside the original and goes stale when the page changes", () => {
  const page = { rawText: "I paid him $500 on May 1." };
  const msgs = PageTranslate.buildMessages(page.rawText, "es");
  assert.match(msgs[0].content, /into Spanish/);
  assert.throws(() => PageTranslate.buildMessages("x", "xx"));
  PageTranslate.store(page, "es", { translation: "Le pagué $500 el 1 de mayo.", sourceLanguage: "English" }, { at: "2026-01-02T00:00:00Z" });
  assert.strictEqual(page.rawText, "I paid him $500 on May 1.");
  const t = PageTranslate.get(page, "es");
  assert.strictEqual(t.text, "Le pagué $500 el 1 de mayo.");
  assert.strictEqual(t.unofficial, true);
  assert.strictEqual(t.stale, false);
  page.rawText += " Then again on June 1.";
  assert.strictEqual(PageTranslate.get(page, "es").stale, true);
  assert.throws(() => PageTranslate.store(page, "es", { translation: " " }));
});
