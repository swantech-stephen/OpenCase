// Shared module: Sealing (#631). When a filing attaches something private (a document designated confidential under
// the protective order, or pages with Social Security, account or card numbers, birth dates or a minor's name), this
// lists what would be exposed, keeps the requests to file under seal or redacted with their rulings, and warns when
// a draft cites a document whose request isn't granted. Pure logic for the page, the agent tools and the tests.
//   caseData.sealing = [{ id, exhibits: [ids], mode: "seal" | "redact", reasons, status, draftId, createdOn, ruledOn }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Sealing = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const PO = () => (isNode ? require("./protective-order") : self.ProtectiveOrder);
  const pii = () => (isNode ? require("./pii-scan") : self.PiiScan);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const RULES = {
    US: { seal: "Fed. R. Civ. P. 5.2(d)", redact: "Fed. R. Civ. P. 5.2(a)", source: "https://www.law.cornell.edu/rules/frcp/rule_5.2" },
    GA: { seal: "Uniform Superior Court Rule 21", redact: "O.C.G.A. § 9-11-7.1", source: "https://www.gasupreme.us/court-information/uniform-rules/" }
  };
  const rulesFor = id => RULES[str(id).toUpperCase()] || RULES.US;
  const STATUSES = { draft: "Not filed yet", filed: "Filed, waiting on the ruling", granted: "Granted", denied: "Denied" };
  const MODES = { seal: "File under seal", redact: "File a redacted copy" };

  const list = caseData => {
    if (!Array.isArray(caseData.sealing)) caseData.sealing = [];
    return caseData.sealing;
  };

  /**
   * What would be exposed by filing each exhibit: [{ id, name, designated: [{ by, level }], pii: [{ kind, label, pages }],
   * redacted }] for the exhibits that have anything. `ids` limits it to those exhibits.
   */
  function needs(caseData, { ids = null, terms = [] } = {}) {
    const want = ids && ids.length ? new Set(ids.map(str)) : null;
    const desig = PO().designated(caseData);
    const out = [];
    for (const ex of docs().exhibits(caseData)) {
      if (!ex || !ex.id || (want && !want.has(str(ex.id)))) continue;
      const designated = desig.filter(d => d.id === ex.id).map(d => ({ by: d.by, level: d.level }));
      const found = {};
      let redacted = 0;
      pii().scanDocuments([{ doc: ex, label: ex.id }], { terms }).forEach(p => {
        redacted += p.redacted;
        p.hits.forEach(h => { (found[h.kind] = found[h.kind] || new Set()).add(p.page + 1); });
      });
      const piiList = Object.entries(found).map(([kind, pages]) => ({ kind, label: (pii().KINDS[kind] || {}).label || kind, pages: [...pages] }));
      if (designated.length || piiList.length) out.push({ id: ex.id, name: str(ex.name), designated, pii: piiList, redacted });
    }
    return out;
  }

  /** One line on why an exhibit is private */
  function reasonText(n) {
    const parts = [];
    n.designated.forEach(d => parts.push(`designated ${d.level === "aeo" ? "attorneys' eyes only" : "confidential"} by ${d.by === "us" ? "us" : "the other side"} under the protective order`));
    const plural = p => (p.kind === "term" ? "names or words you listed" : `${p.label.replace(/^(Birth|Card|Account) /, m => m.toLowerCase())}s`);
    n.pii.forEach(p => parts.push(`${plural(p)} on page${p.pages.length === 1 ? "" : "s"} ${p.pages.join(", ")}`));
    return parts.join("; ");
  }

  const nextId = caseData => `seal${list(caseData).reduce((m, r) => Math.max(m, Number(str(r.id).replace(/\D/g, "")) || 0), 0) + 1}`;

  /** Adds a request; returns it */
  function add(caseData, { exhibits = [], mode = "seal", reasons = "", draftId = "", today = "" } = {}) {
    const r = { id: nextId(caseData), exhibits: [...new Set(exhibits.map(str).filter(Boolean))], mode: MODES[mode] ? mode : "seal",
      reasons: str(reasons), status: "draft", draftId: str(draftId), createdOn: str(today), ruledOn: "" };
    list(caseData).push(r);
    return r;
  }

  function setStatus(caseData, id, status, { today = "" } = {}) {
    const r = list(caseData).find(x => x.id === id);
    if (!r || !STATUSES[status]) return null;
    r.status = status;
    r.ruledOn = status === "granted" || status === "denied" ? str(today) : "";
    return r;
  }

  function remove(caseData, id) {
    caseData.sealing = list(caseData).filter(r => r.id !== id);
  }

  /** The request covering an exhibit, granted ones first */
  function requestFor(caseData, id) {
    const all = list(caseData).filter(r => r.exhibits.includes(str(id)));
    return all.find(r => r.status === "granted") || all[all.length - 1] || null;
  }

  const textOf = html => str(html).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
  const mentions = (text, id) => new RegExp(`(^|[^\\w])${str(id).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/^Exhibit\s+/i, "Ex(?:h(?:ibit)?)?\\.?\\s*")}(?![\\w])`, "i").test(text);

  /**
   * The private exhibits a draft cites without a granted request to seal or redact them:
   * [{ id, why, request }] (request: the pending or denied one, or null).
   */
  function warnings(caseData, html, { terms = [] } = {}) {
    const text = textOf(html);
    const cited = docs().exhibits(caseData).filter(ex => ex && ex.id && mentions(text, ex.id)).map(ex => ex.id);
    if (!cited.length) return [];
    return needs(caseData, { ids: cited, terms })
      .map(n => ({ id: n.id, why: reasonText(n), request: requestFor(caseData, n.id) }))
      .filter(w => !(w.request && w.request.status === "granted"));
  }

  /** The motion's numbered paragraphs (plain HTML strings) */
  function motionParagraphs({ mode = "seal", items = [], law = "US", movant = "Movant", filing = "" } = {}) {
    const r = rulesFor(law);
    const rule = mode === "redact" ? r.redact : r.seal;
    const what = filing ? ` with ${esc(filing)}` : "";
    const out = [];
    out.push(mode === "redact"
      ? `${esc(movant)} asks leave to file redacted copies of the exhibits listed below${what}, with the redacted information removed from the public record${rule ? `, under ${esc(rule)}` : ""}.`
      : `${esc(movant)} asks leave to file the exhibits listed below${what} under seal${rule ? `, under ${esc(rule)}` : ""}.`);
    items.forEach(it => out.push(`<strong>${esc(it.id)}${it.name ? ` (${esc(it.name)})` : ""}.</strong> ${esc(it.why.charAt(0).toUpperCase() + it.why.slice(1))}.`));
    out.push(mode === "redact"
      ? `The redactions are limited to the information described above. The rest of each exhibit is filed in the public record, and an unredacted copy is available to the Court on request.`
      : `Filing these exhibits publicly would disclose the private information described above. No less restrictive alternative, such as redaction, would protect it${items.some(i => i.designated && i.designated.length) ? ", and the protective order entered in this case requires that designated material be kept confidential" : ""}. A redacted public version is filed with this motion.`);
    return out;
  }

  return { RULES, rulesFor, STATUSES, MODES, needs, reasonText, add, setStatus, remove, requestFor, warnings, motionParagraphs, mentions };
});
