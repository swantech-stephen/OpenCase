// Privilege screen (issue #203): before a production goes out, flag exhibits that may be privileged or work
// product, from their text and metadata: privilege wording ("attorney-client", "work product", "legal advice"…),
// weaker hints ("draft", "do not forward") and anyone listed as Counsel under People (names, aliases, emails, also
// in an email's From/To/Cc). Each flag is withheld, redacted (#119) or cleared; a cleared flag comes back only if
// the reasons change. Pure logic shared by the browser and the tests.
//   PrivilegeScreen.screen(caseData)          -> [{ ex, label, index, reasons, pages, snippets, strength, status }]
//   PrivilegeScreen.unreviewed(caseData, exs) -> the flags still open among those exhibits
//   PrivilegeScreen.clear(ex, flag) / reopen(ex)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PrivilegeScreen = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const people = () => (isNode ? require("./people") : self.People);
  const production = () => (isNode ? require("./production-export") : self.ProductionExport);
  const str = v => (v == null ? "" : String(v));

  // Wording that usually marks a privileged communication or work product; weak ones only add to other reasons
  const TERMS = [
    { label: "attorney-client", re: /attorney[\s-]*client|solicitor[\s-]*client/i },
    { label: "privileged", re: /\bprivileged\b/i },
    { label: "work product", re: /work[\s-]*product/i },
    { label: "legal advice", re: /legal\s+advice/i },
    { label: "prepared for counsel", re: /(prepared|requested)\s+(at\s+the\s+(request|direction)\s+of|for)\s+(counsel|(our|my|your)\s+(attorney|lawyer))/i },
    { label: "in anticipation of litigation", re: /in\s+anticipation\s+of\s+litigation/i },
    { label: "draft", re: /\bdraft\b/i, weak: true },
    { label: "do not forward", re: /do\s+not\s+(forward|distribute)/i, weak: true }
  ];

  const pageText = p => `${str(p && p.rawText)} ${str(p && p.textExtract)} ${str(p && p.extractedText)}`;
  const metaFields = ex => Object.assign({}, ...(Array.isArray(ex && ex.metadata) ? ex.metadata : []).map(r => (r && r.fields) || {}));

  /** Words to look for for one person: name, aliases, and the email address in their contact */
  function needlesFor(p) {
    const emails = str(p.contact).match(/[^\s,;<>]+@[^\s,;<>]+/g) || [];
    return [p.name, ...(p.aliases || []), ...emails].map(s => str(s).trim()).filter(s => s.length >= 4);
  }
  const has = (text, needle) => text.toLowerCase().includes(needle.toLowerCase());

  function snippetAt(text, re) {
    const flat = text.replace(/\s+/g, " ");
    const m = re.exec(flat);
    if (!m) return "";
    const a = Math.max(0, m.index - 50), b = Math.min(flat.length, m.index + m[0].length + 50);
    return `${a ? "…" : ""}${flat.slice(a, b).trim()}${b < flat.length ? "…" : ""}`;
  }

  /** The reasons one exhibit may be privileged, or null */
  function flagFor(ex, counsel) {
    const reasons = [];
    const pages = new Set();
    const snippets = [];
    const pagesOf = (test) => (ex.pages || []).map((p, i) => (test(pageText(p)) ? i + 1 : 0)).filter(Boolean);
    const desc = `${str(ex.userDescription)} ${str(ex.description)} ${str(ex.name)}`;
    TERMS.forEach(t => {
      const on = pagesOf(text => t.re.test(text));
      if (!on.length && !t.re.test(desc)) return;
      reasons.push({ kind: "term", label: `“${t.label}”`, weak: Boolean(t.weak), pages: on });
      on.forEach(n => pages.add(n));
      if (snippets.length < 3 && on.length && !snippets.some(s => s.page === on[0])) snippets.push({ page: on[0], text: snippetAt(pageText(ex.pages[on[0] - 1]), new RegExp(t.re.source, "i")) });
    });
    const meta = metaFields(ex);
    const metaText = [meta.author, meta.recipients, meta.from, meta.to, meta.cc].map(str).join(" ");
    counsel.forEach(p => {
      const words = needlesFor(p);
      if (!words.length) return;
      const inMeta = words.some(w => has(metaText, w));
      const on = pagesOf(text => words.some(w => has(text, w)));
      if (!inMeta && !on.length) return;
      reasons.push({ kind: "counsel", label: `counsel ${p.name}${inMeta ? " (sender or recipient)" : ""}`, weak: false, pages: on });
      on.forEach(n => pages.add(n));
    });
    if (!reasons.length || reasons.every(r => r.weak)) return null;
    return { reasons, pages: [...pages].sort((a, b) => a - b), snippets, strength: reasons.filter(r => !r.weak).length };
  }

  const signatureOf = flag => flag.reasons.map(r => r.label).sort().join("|");

  function statusOf(ex, flag) {
    if (production().privilegeOf(ex)) return "withheld";
    if (production().redactionOf(ex)) return "redacted";
    if (ex.privilegeScreen && ex.privilegeScreen.cleared === signatureOf(flag)) return "cleared";
    return "open";
  }

  /** Every flagged exhibit, strongest first */
  function screen(caseData) {
    const counsel = people().kept(caseData).filter(p => p.role === "Counsel");
    const out = [];
    docs().exhibits(caseData).forEach((ex, index) => {
      const flag = flagFor(ex, counsel);
      if (flag) out.push({ ex, label: ex.id || `Exhibit ${index + 1}`, index, ...flag, status: statusOf(ex, flag) });
    });
    return out.sort((a, b) => (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1) || b.strength - a.strength || a.index - b.index);
  }

  /** The flags not yet decided among the given exhibits (all when exhibits is null) */
  function unreviewed(caseData, exhibits = null) {
    const set = exhibits ? new Set(exhibits) : null;
    return screen(caseData).filter(f => f.status === "open" && (!set || set.has(f.ex)));
  }

  function clear(ex, flag) { ex.privilegeScreen = { cleared: signatureOf(flag) }; }
  function reopen(ex) { delete ex.privilegeScreen; if (production().privilegeOf(ex)) production().setPrivilege(ex, null); }

  /** "Attorney-client privilege" or "Work product", from what was found */
  function basisFor(flag) {
    const t = flag.reasons.map(r => r.label).join(" ");
    const wp = /work product|anticipation/.test(t), ac = /attorney-client|legal advice|counsel|privileged/.test(t);
    return wp && ac ? "Attorney-client privilege; work product" : wp ? "Work product" : "Attorney-client privilege";
  }

  const describe = flag => flag.reasons.map(r => `${r.label}${r.pages.length ? ` (Pg ${r.pages.join(", ")})` : ""}`).join("; ");

  return { TERMS, screen, unreviewed, clear, reopen, basisFor, describe, signatureOf };
});
