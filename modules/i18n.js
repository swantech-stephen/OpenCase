// Languages (issue #310): the screen in the person's language. The English text is the key: a strings file per
// language (strings-es.js) maps each English string to its translation, and a "{name}" placeholder in a key matches
// any text there (names, dates, counts), so text built at run time translates too. Pure: shared with Node tests,
// which check that every string on the main screen has a translation. apply-language.js puts it on the page.
// Papers drafted for court are never translated: they stay in the court's language.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.I18n = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const LANGUAGES = [
    { id: "en", name: "English", english: "English", ai: "" },
    { id: "es", name: "Español", english: "Spanish", ai: "Spanish" }
  ];
  const tables = {};   // lang -> { exact: Map, templates: [{ key, re, names, out }] }
  // Placeholders with these names match only their kind of text, so "{n} interrogatories" never matches a sentence
  const KINDS = {
    n: "(\\d[\\d,]*)",
    day: "(\\d{1,2})",
    year: "(\\d{4})",
    month: "(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\\.?"
  };

  const norm = s => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  /** Adds (or replaces) a language's strings: { "English text": "translation", "Due {date}": "Vence el {date}" } */
  function register(lang, strings) {
    const t = tables[lang] || (tables[lang] = { exact: new Map(), templates: [] });
    Object.entries(strings || {}).forEach(([en, out]) => {
      const key = norm(en);
      if (!key || typeof out !== "string") return;
      if (/\{[a-z][\w]*\}/i.test(key)) {
        const names = [];
        const re = new RegExp("^" + key.split(/(\{[a-z][\w]*\})/i).map(part => {
          const m = /^\{([a-z][\w]*)\}$/i.exec(part);
          if (m) { names.push(m[1]); return KINDS[m[1]] || "(.+?)"; }
          return escRe(part);
        }).join("") + "$", "s");
        t.templates = t.templates.filter(x => x.key !== key);
        t.templates.push({ key, re, names, out });
      } else t.exact.set(key, out);
    });
  }

  function table(lang) {
    if (!tables[lang] && isNode && lang !== "en") { try { require(`./strings-${lang}`); } catch {} }
    return tables[lang];
  }

  /** The translation of one English string, or null when there is none (the caller keeps the English) */
  function lookup(text, lang) {
    if (!lang || lang === "en") return null;
    const t = table(lang);
    const key = norm(text);
    if (!t || !key) return null;
    if (t.exact.has(key)) return t.exact.get(key);
    if (key.length > 600) return null;
    for (const tpl of t.templates) {
      const m = tpl.re.exec(key);
      if (!m) continue;
      const vals = {};
      tpl.names.forEach((n, i) => { vals[n] = translate(m[i + 1], lang); });
      return tpl.out.replace(/\{([a-z][\w]*)\}/gi, (_, n) => (n in vals ? vals[n] : `{${n}}`));
    }
    return null;
  }

  /** The text in `lang`, or the English unchanged */
  function translate(text, lang) {
    const out = lookup(text, lang);
    return out == null ? text : out;
  }

  /** Every English key of a language (for tests and the coverage check) */
  function keys(lang) {
    const t = table(lang);
    return t ? [...t.exact.keys(), ...t.templates.map(x => x.key)] : [];
  }

  /** The line added to an AI prompt so it answers in the reader's language; empty in English */
  function aiLine(lang, { papers = false } = {}) {
    const L = LANGUAGES.find(l => l.id === lang);
    if (!L || !L.ai) return "";
    return `The person reads ${L.ai}: write your reply to them in ${L.ai}.` +
      (papers ? " Papers drafted for court stay in the court's language (English), because that is what the court accepts; say so if asked to translate one." : "");
  }

  return { LANGUAGES, register, lookup, translate, keys, aiLine, norm };
});
