// Shared module: TheirSignatures (#635). Their discovery responses to our requests usually have to be signed, and
// interrogatory answers given under oath by the party, with a certificate of service. This reads each response
// document the other side served for what is missing, so it can go into the deficiency letter. Pure logic.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TheirSignatures = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const docsLib = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const ingest = () => (isNode ? require("./discovery-ingest") : self.DiscoveryIngest);
  const sides = () => (isNode ? require("./party-side") : self.PartySide);
  const str = v => (v == null ? "" : String(v));

  const RULES = {
    US: { oath: "Fed. R. Civ. P. 33(b)(3) and (5)", sign: "Fed. R. Civ. P. 26(g)(1)", service: "Fed. R. Civ. P. 5(d)(1)" },
    GA: { oath: "O.C.G.A. § 9-11-33", sign: "", service: "O.C.G.A. § 9-11-5" }
  };
  const ruleFor = law => RULES[str(law).toUpperCase()] || RULES.US;

  const OATH = /\bVERIFICATION\b|\bunder\s+(?:the\s+)?penalt(?:y|ies)\s+of\s+perjury\b|\bsworn\s+to\s+(?:and\s+subscribed\s+)?before\s+me\b|\bsubscribed\s+and\s+sworn\b|\bbeing\s+(?:first\s+)?duly\s+sworn\b|\bnotary\s+public\b|\b28\s+U\.?S\.?C\.?\s+§?\s*1746\b/i;
  const SIGNED = /\/s\/\s*\S|\bRespectfully\s+submitted\b|\b(?:Attorneys?|Counsel)\s+for\s+(?:the\s+)?(?:Plaintiff|Defendant)|\bBar\s+(?:No|Number)\.?\s*:?\s*\d|\bpro\s+se\b|\bBy:\s*_{3,}|\bBy:\s+[A-Z]/i;
  const CERT = /\bCERTIFICATE\s+OF\s+SERVICE\b/i;
  const DATE = /\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b\d{1,2}(?:st|nd|rd|th)?\s+day\s+of\s+[A-Z][a-z]+,?\s+\d{4}\b/;

  /**
   * What a response document is missing: { interrogatories, flags: [{ code, text, rule }] }.
   * `interrogatories`: whether it answers interrogatories (which need an oath).
   */
  function check(text, { law = "US" } = {}) {
    const t = str(text);
    const r = ruleFor(law);
    const interrogatories = /\binterrogator(?:y|ies)\b/i.test(t.slice(0, 3000));
    const flags = [];
    if (interrogatories && !OATH.test(t)) flags.push({ code: "oath", text: "The interrogatory answers aren't verified under oath: no verification page, notary or declaration under penalty of perjury.", rule: r.oath });
    if (!SIGNED.test(t)) flags.push({ code: "signed", text: "The responses aren't signed by their lawyer (or by the party, if not represented).", rule: r.sign });
    const cert = CERT.exec(t);
    if (!cert) flags.push({ code: "service", text: "There's no certificate of service saying when and how they were served.", rule: r.service });
    else if (!DATE.test(t.slice(cert.index, cert.index + 1500))) flags.push({ code: "service-date", text: "The certificate of service doesn't give a date.", rule: r.service });
    return { interrogatories, flags };
  }

  const keyOf = doc => str(doc && (doc.id || doc.name));
  const textOf = doc => (Array.isArray(doc && doc.pages) ? doc.pages : []).map(p => str(p && (p.rawText || p.text || p.extractedText))).join("\n");
  const store = caseData => {
    if (!caseData.theirSignatures || typeof caseData.theirSignatures !== "object") caseData.theirSignatures = {};
    return caseData.theirSignatures;
  };

  /**
   * Every response the other side served to our requests, with what each is missing:
   * [{ key, label, interrogatories, flags, resolved }]. Documents that aren't responses to our requests are skipped.
   */
  function review(caseData, { law = "US" } = {}) {
    const ours = sides().ourSide(caseData && caseData.partyRole);
    const done = (caseData && caseData.theirSignatures) || {};
    const out = [];
    docsLib().all(caseData).forEach(doc => {
      if (docsLib().kindOf(doc) !== "discovery") return;
      const text = textOf(doc);
      if (text.trim().length < 80) return;
      const about = ingest().describeDocument(text);
      if (!about.isResponse || about.servedBy !== ours) return;
      const c = check(text, { law });
      out.push({ key: keyOf(doc), label: str(doc.id || doc.name), interrogatories: c.interrogatories, flags: c.flags, resolved: !!(done[keyOf(doc)] && done[keyOf(doc)].resolved) });
    });
    return out;
  }

  /** Open problems only */
  const problems = (caseData, opts) => review(caseData, opts).filter(r => r.flags.length && !r.resolved);

  function setResolved(caseData, key, resolved) {
    const s = store(caseData);
    if (resolved) s[key] = { resolved: true, at: new Date().toISOString() }; else delete s[key];
  }

  const esc = s => str(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  /** The letter's paragraphs about signatures, oath and service ("" when there's nothing to say) */
  function letterHtml(list) {
    if (!list || !list.length) return "";
    return `<p><strong><u>Signatures, verification and service</u></strong></p>${list.map(r => `
      <p><strong>${esc(r.label)}:</strong></p>${r.flags.map(f => `<p style="margin-left: 24pt;">${esc(f.text)}${f.rule ? ` See ${esc(f.rule)}.` : ""}</p>`).join("")}`).join("")}
      <p>Please serve ${list.some(r => r.flags.some(f => f.code === "oath")) ? "a signed verification for the interrogatory answers and " : ""}signed responses with a dated certificate of service.</p>`;
  }

  return { RULES, ruleFor, check, review, problems, setResolved, letterHtml };
});
