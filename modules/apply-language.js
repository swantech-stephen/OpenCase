// Puts the chosen language on the screen (issue #310). The page is written in English; in another language every
// text node and every placeholder, title and aria-label whose English is in the strings file (I18n) is swapped for
// its translation, and a MutationObserver does the same for whatever the app draws later. The English is kept, so
// switching back restores it. Nothing in the case is changed: case content (facts, documents, drafts, chat replies)
// is left as written, and papers for court stay in the court's language. In English nothing runs at all, except on
// a records matter (#1380): there the same pass swaps a lawsuit's words for records ones (RecordsWording), so a
// window says "document" where it would say "exhibit".

const LANGUAGE_KEY = "opencase-language";
const LANG_ATTRS = ["placeholder", "title", "aria-label"];
// Where the person's own words and the case's papers are shown: never translated
const LANG_SKIP = "script, style, textarea, input, [contenteditable], [data-no-translate], .chat-msg-content, .timeline-event, .discovery-text, .page-source, #matterTitle, .doc-preview, .page-text, .draft-body, #documentPreview, .output-content, pre, code";
const langOriginal = new WeakMap();   // text node -> its English text
let langObserver = null;

window.currentLanguage = function currentLanguage() {
  try { return localStorage.getItem(LANGUAGE_KEY) || "en"; } catch { return "en"; }
};

/** A string for code that builds text (alerts, toasts): its translation, or the English */
window.tr = function tr(text) {
  const out = screenText(text, currentLanguage());
  return out == null ? text : out;
};

/** What a piece of English screen text should read as now, or null to leave it */
function screenText(english, lang) {
  const records = screenDialect === "records" ? RecordsWording.lookup(english) : null;
  if (lang === "en") return records;
  if (records != null) { const out = I18n.lookup(records, lang); if (out != null) return out; }
  const out = I18n.lookup(english, lang);
  return out == null ? records : out;
}

const langSkipped = el => !!(el && el.closest && el.closest(LANG_SKIP));

function langTextNode(node, lang) {
  const parent = node.parentElement;
  if (!parent || langSkipped(parent)) return;
  const now = node.nodeValue;
  let english = langOriginal.get(node);
  // The app wrote new text into this node since it was translated: that text is the English now
  if (english !== undefined && now !== node.__langOut) english = undefined;
  if (english === undefined) english = now;
  if (!/[A-Za-z]/.test(english)) return;
  const out = screenText(english, lang);
  if (out == null) {
    if (langOriginal.has(node) && now !== english) node.nodeValue = english;
    langOriginal.delete(node);
    return;
  }
  const lead = english.match(/^\s*/)[0];
  const trail = english.match(/\s*$/)[0];
  const value = lead + out + trail;
  langOriginal.set(node, english);
  node.__langOut = value;
  if (now !== value) node.nodeValue = value;
}

function langAttrs(el, lang) {
  if (langSkipped(el) && !/^(INPUT|TEXTAREA)$/.test(el.tagName)) return;
  for (const a of LANG_ATTRS) {
    if (!el.hasAttribute(a)) continue;
    const key = `data-en-${a}`;
    const english = el.getAttribute(key) ?? el.getAttribute(a);
    const out = screenText(english, lang);
    if (out == null) {
      if (el.hasAttribute(key)) { el.setAttribute(a, el.getAttribute(key)); el.removeAttribute(key); }
      continue;
    }
    if (!el.hasAttribute(key)) el.setAttribute(key, english);
    if (el.getAttribute(a) !== out) el.setAttribute(a, out);
  }
}

/** Translates (or restores) everything under root */
window.translateTree = function translateTree(root, lang = currentLanguage()) {
  if (!root) return;
  if (root.nodeType === 3) { langTextNode(root, lang); return; }
  if (root.nodeType !== 1 && root.nodeType !== 9) return;
  if (root.nodeType === 1) { if (root.closest && root.closest(LANG_SKIP) && root.matches && !root.matches("input, textarea")) return; langAttrs(root, lang); }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: n => (n.nodeType === 1 && n.matches(LANG_SKIP) && !n.matches("input, textarea") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
  });
  let n;
  while ((n = walker.nextNode())) {
    if (n.nodeType === 3) langTextNode(n, lang);
    else langAttrs(n, lang);
  }
};

function langObserve(lang) {
  if (langObserver) { langObserver.disconnect(); langObserver = null; }
  if (lang === "en-off") return;
  if ((lang === "en" && screenDialect !== "records") || typeof MutationObserver !== "function") return;
  langObserver = new MutationObserver(records => {
    for (const r of records) {
      if (r.type === "characterData") langTextNode(r.target, lang);
      else if (r.type === "attributes") langAttrs(r.target, lang);
      else r.addedNodes.forEach(node => translateTree(node, lang));
    }
  });
  langObserver.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: LANG_ATTRS });
}

/** Shows the app in `lang` ("en", "es") and remembers the choice on this computer */
window.setLanguage = function setLanguage(lang) {
  document.querySelectorAll(".court-language-note").forEach(n => { n.hidden = (lang || "en") === "en"; });
  if (!I18n.LANGUAGES.some(l => l.id === lang)) lang = "en";
  try { localStorage.setItem(LANGUAGE_KEY, lang); } catch {}
  document.documentElement.lang = lang;
  const picker = document.getElementById("languageSelect");
  if (picker && picker.value !== lang) picker.value = lang;
  langObserve("en-off");           // stop watching while the page is rewritten
  translateTree(document.body, lang);
  langObserve(lang);
};

/** Switches the screen between a lawsuit's words and a records matter's; redraws the text when it changes */
window.setScreenDialect = function setScreenDialect(dialect) {
  dialect = dialect === "records" ? "records" : "court";
  if (dialect === screenDialect) return false;
  screenDialect = dialect;
  const lang = currentLanguage();
  langObserve("en-off");
  translateTree(document.body, lang);
  langObserve(lang);
  return true;
};

/** Fills the language picker in the top bar */
window.renderLanguagePicker = function renderLanguagePicker() {
  const picker = document.getElementById("languageSelect");
  if (!picker) return;
  picker.innerHTML = I18n.LANGUAGES.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join("");
  picker.value = currentLanguage();
  picker.onchange = () => setLanguage(picker.value);
};

/** The locale for dates and numbers shown on the screen (court papers keep en-US) */
window.uiLocale = function uiLocale() {
  return currentLanguage() === "es" ? "es-US" : "en-US";
};

/**
 * A developer report (issue #353): the English text under root that has no translation in `lang`.
 * Skips what is never translated (case content, papers, hidden menus' own skip list) and text without letters.
 * Returns [{ text, where }], one per distinct string.
 */
window.untranslatedText = function untranslatedText(root = document.body, lang = currentLanguage()) {
  const seen = new Map();
  const add = (text, el, kind) => {
    const t = String(text || "").replace(/\s+/g, " ").trim();
    if (!/[A-Za-z]{2}/.test(t) || seen.has(t)) return;
    if (I18n.lookup(t, lang) != null) return;
    const where = el ? (el.id ? `#${el.id}` : (el.className && typeof el.className === "string" ? `${el.tagName.toLowerCase()}.${el.className.split(/\s+/)[0]}` : el.tagName.toLowerCase())) : "";
    seen.set(t, { text: t, where: kind ? `${where} [${kind}]` : where });
  };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: n => (n.nodeType === 1 && n.matches(LANG_SKIP) && !n.matches("input, textarea") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
  });
  let n;
  while ((n = walker.nextNode())) {
    if (n.nodeType === 3) {
      const parent = n.parentElement;
      if (!parent || langSkipped(parent) || langOriginal.has(n)) continue;
      add(n.nodeValue, parent);
    } else {
      for (const a of LANG_ATTRS) if (n.hasAttribute(a) && !n.hasAttribute(`data-en-${a}`)) add(n.getAttribute(a), n, a);
    }
  }
  return [...seen.values()];
};
