// "Translate (unofficial)" in the page viewer (issue #310): the page's text beside its translation, marked
// unofficial. The translation is kept on the page (PageTranslate) and never replaces the original.

/** Translates one page of a document or exhibit into `target` and keeps it on the page */
window.translatePage = async function translatePage(item, index, target, { outside = false } = {}) {
  const page = item && item.pages && item.pages[index];
  if (!page || !String(page.rawText || "").trim()) throw new Error("This page has no text to translate yet. Read it first (OCR) or type its text.");
  const messages = PageTranslate.buildMessages(page.rawText, target);
  const run = () => streamFetchJSON({
    model: MODEL_NAME, temperature: 0, messages,
    response_format: { type: "json_schema", json_schema: { name: "page_translation", strict: true, schema: PageTranslate.SCHEMA } }
  }, "Translating the page");
  const reply = window.agentPool ? await agentPool.run(() => run(), { label: `Translate ${item.id || item.name || "page"}, page ${index + 1}`, group: "translate", outside }) : await run();
  const entry = PageTranslate.store(page, target, reply, { model: MODEL_NAME });
  saveCaseState();
  return entry;
};

/** The side-by-side window: original text and its unofficial translation */
window.openPageTranslation = function openPageTranslation(item, index, title = "") {
  const page = item && item.pages && item.pages[index];
  if (!page) return;
  const ui = currentLanguage();
  let target = ui !== "en" ? ui : "es";
  const content = document.createElement("div");
  content.className = "page-translate";
  const draw = (status = "") => {
    const t = PageTranslate.get(page, target);
    content.innerHTML = `
      <p class="translation-note">${esc(tr(PageTranslate.NOTE))}</p>
      <label class="field-label">${esc(tr("Translate into"))}
        <select class="field-input" data-pt-target>${I18n.LANGUAGES.map(l => `<option value="${l.id}"${l.id === target ? " selected" : ""}>${esc(l.name)}</option>`).join("")}</select>
      </label>
      <div class="page-translate-cols">
        <div><h4>${esc(tr("Original"))}</h4><div class="page-translation" data-no-translate>${esc(page.rawText || "")}</div></div>
        <div><h4>${esc(tr("Unofficial translation"))}</h4>
          ${t ? `<div class="page-translation" data-no-translate lang="${esc(target)}">${esc(t.text)}</div>
            <p class="field-hint">${esc(t.stale ? tr("The page text changed since this was translated. Translate again.") : `${tr("Translated")} ${String(t.at).slice(0, 10)}${t.model ? ` · ${t.model}` : ""}`)}</p>`
          : `<p class="field-hint">${esc(tr("Not translated yet."))}</p>`}
        </div>
      </div>
      <p><button type="button" class="btn btn-primary" data-pt-go>${esc(tr("Translate"))}</button></p>
      <p class="field-hint" role="status">${esc(status)}</p>`;
    content.querySelector("[data-pt-target]").onchange = e => { target = e.target.value; draw(); };
    content.querySelector("[data-pt-go]").onclick = async () => {
      draw(tr("Translating…"));
      try { await translatePage(item, index, target); draw(); }
      catch (e) { draw(`${tr("Couldn't translate")}: ${e.message}`); }
    };
  };
  draw();
  return openDialog({
    title: `${tr("Translate (unofficial)")}${title ? `: ${title}, ${tr("page")} ${index + 1}` : ""}`,
    content,
    actions: [{ label: tr("Close"), value: "close" }]
  });
};
