// Unofficial translation of a document page (issue #310): the page's text in another language, shown beside the
// original and always marked unofficial. The original stays the record: a translation is kept on the page as a note
// (page.translations[lang]) with the fingerprint of the text it was made from, so an edited page shows its
// translation as out of date. Never used for papers drafted for court. Pure: shared with Node tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PageTranslate = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const hash = () => (isNode ? require("./case-hash") : self.CaseHash);
  const i18n = () => (isNode ? require("./i18n") : self.I18n);
  const str = v => (v == null ? "" : String(v));
  const MAX_TEXT = 12000;
  const NOTE = "Unofficial translation. The original is the record; file and quote the original.";

  const SCHEMA = {
    type: "object", additionalProperties: false, required: ["translation", "sourceLanguage"],
    properties: {
      translation: { type: "string", description: "The whole text translated, keeping its line breaks, numbering, names, dates and amounts." },
      sourceLanguage: { type: "string", description: "The language the text is written in, in English (e.g. 'English', 'Spanish')." }
    }
  };

  const languageName = id => (i18n().LANGUAGES.find(l => l.id === id) || {}).english || "";
  const fingerprint = text => hash().hashString(str(text));

  function buildMessages(text, target) {
    const to = languageName(target);
    if (!to) throw new Error(`No such language: ${target}`);
    return [
      {
        role: "system",
        content: [
          `You translate a page of a court case's documents into ${to}, for a reader who reads ${to}.`,
          "Translate everything, faithfully and completely: don't summarize, explain, correct or leave anything out.",
          "Keep line breaks, paragraph and request numbers, names, case numbers, dates, amounts and exhibit labels as they are.",
          "If a legal term has no exact equivalent, translate it and keep the original term in parentheses once.",
          "If part of the text is already in the target language, keep it as is."
        ].join(" ")
      },
      { role: "user", content: `Text to translate into ${to}:\n"""\n${str(text).slice(0, MAX_TEXT)}\n"""` }
    ];
  }

  /** Keeps the model's reply on the page; returns the stored translation */
  function store(page, target, reply, { model = "", at = new Date().toISOString() } = {}) {
    const text = str(reply && reply.translation).trim();
    if (!text) throw new Error("The model returned no translation.");
    if (!page.translations || typeof page.translations !== "object") page.translations = {};
    const entry = {
      text, at, model: str(model), from: str(reply.sourceLanguage).trim(),
      source: fingerprint(page.rawText), clipped: str(page.rawText).length > MAX_TEXT, unofficial: true
    };
    page.translations[target] = entry;
    return entry;
  }

  /** The page's translation into `target`, with stale: true when the page text changed since */
  function get(page, target) {
    const t = page && page.translations && page.translations[target];
    if (!t || !t.text) return null;
    return { ...t, stale: t.source !== fingerprint(page.rawText) };
  }

  return { NOTE, SCHEMA, MAX_TEXT, buildMessages, store, get, languageName, fingerprint };
});
