// Prove damages after a default (#768). A default settles liability, but damages that aren't a sum certain (a
// fixed amount you can compute from the papers) still have to be proved, usually at a hearing or on declarations
// (Fed. R. Civ. P. 55(b)(2); O.C.G.A. § 9-11-55(a)). If the defaulted party has appeared, federal court requires
// written notice at least 7 days before the hearing (Rule 55(b)(2)). This builds the proof packet from Damages:
// each item with the exhibit or testimony behind it, what's unsupported, and the declaration, exhibit list and
// proposed judgment. Kept as:
//
//   caseData.defaultHearing = { on, time, sumCertain, appeared, noticeSentOn, costs (cents), declarant,
//                               testimony: { [damagesLineId]: "who will say it" } }
//
// Pure logic with no DOM code, shared by the browser (window.DefaultDamages) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DefaultDamages = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const D = () => (isNode ? require("./damages") : self.Damages);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => { const [y, m, day] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, day) + n * 86400000).toISOString().slice(0, 10); };
  const truthy = v => v === true || v === "true" || v === "on";
  const NOTICE_DAYS = 7;

  const RULES = {
    US: { proof: "Fed. R. Civ. P. 55(b)(2)", clerk: "Fed. R. Civ. P. 55(b)(1)", notice: `If the party has appeared, written notice at least ${NOTICE_DAYS} days before the hearing (Fed. R. Civ. P. 55(b)(2))`, oath: "I declare under penalty of perjury under the laws of the United States of America that the foregoing is true and correct (28 U.S.C. § 1746)." },
    OTHER: { proof: "your state's rule on default judgments", clerk: "your state's rule on default judgments", notice: "Check whether the court requires notice of the hearing to the defaulted party", oath: "" },
    GA: { proof: "O.C.G.A. § 9-11-55(a)", clerk: "O.C.G.A. § 9-11-55(a)", notice: "Check whether the court requires notice of the hearing to the defaulted party", oath: "" }
  };
  /** "US" (or blank) is federal court; other ids are states */
  const federal = l => !str(l) || str(l).toUpperCase() === "US";
  const law = l => (federal(l) ? RULES.US : RULES[str(l).toUpperCase()] && str(l).toUpperCase() !== "OTHER" ? RULES[str(l).toUpperCase()] : RULES.OTHER);
  const lawOf = caseData => str(caseData.caseInfo && caseData.caseInfo.jurisdiction).toUpperCase() || "US";

  function state(caseData) {
    const h = caseData.defaultHearing && typeof caseData.defaultHearing === "object" && !Array.isArray(caseData.defaultHearing) ? caseData.defaultHearing : {};
    if (!h.testimony || typeof h.testimony !== "object") h.testimony = {};
    caseData.defaultHearing = h;
    return h;
  }

  function set(caseData, fields = {}) {
    const h = state(caseData);
    for (const k of ["on", "noticeSentOn"]) if (k in fields) { const d = str(fields[k]); if (d && !ISO.test(d)) return { error: "Dates are YYYY-MM-DD." }; h[k] = d; }
    if ("time" in fields) h.time = str(fields.time).slice(0, 40);
    if ("declarant" in fields) h.declarant = str(fields.declarant).slice(0, 200);
    for (const k of ["sumCertain", "appeared"]) if (k in fields) h[k] = truthy(fields[k]);
    if ("costs" in fields) h.costs = D().parseAmount(fields.costs) || 0;
    if (fields.testimony && typeof fields.testimony === "object") Object.entries(fields.testimony).forEach(([id, who]) => { if (str(who)) h.testimony[id] = str(who).slice(0, 200); else delete h.testimony[id]; });
    return { hearing: h };
  }

  /** Each kept damages line with what backs it: [{ ...line, proof: "exhibit"|"testimony"|"none", by }] */
  function items(caseData) {
    const h = state(caseData);
    return D().kept(caseData).map(l => {
      const by = l.cite ? l.cite : h.testimony[l.id] || "";
      return { ...l, proof: l.cite ? "exhibit" : h.testimony[l.id] ? "testimony" : "none", by };
    });
  }

  /** The proof packet's numbers: { principal, interest, costs, total, unsupported[] } */
  function summary(caseData, { today = todayIso() } = {}) {
    const t = D().totals(caseData, today), h = state(caseData), list = items(caseData);
    const costs = Number(h.costs) || 0;
    return { principal: t.principal, interest: t.interest, costs, total: t.total + costs, count: list.length, unsupported: list.filter(i => i.proof === "none"), byExhibit: list.filter(i => i.proof === "exhibit").length };
  }

  /** The steps before the hearing: [{ id, text, done }] */
  function checklist(caseData, { today = todayIso(), drafts = caseData.drafts || [], law: l = lawOf(caseData) } = {}) {
    const h = state(caseData), s = summary(caseData, { today }), path = caseData.defaultPath || {};
    const has = type => (Array.isArray(drafts) ? drafts : []).some(d => d && d.type === type);
    return [
      { id: "default", text: "Default entered", done: !!path.entered },
      { id: "military", text: "Military-service affidavit or declaration (50 U.S.C. § 3931)", done: !!path.military },
      { id: "items", text: s.count ? `Every damages item has proof (${s.count - s.unsupported.length} of ${s.count})` : "List the damages items in Damages", done: !!s.count && !s.unsupported.length },
      h.sumCertain ? null : { id: "hearing", text: "Hearing date set", done: !!h.on },
      h.appeared && !h.sumCertain ? { id: "notice", text: `Notice of the hearing sent${h.on && federal(l) ? ` by ${addDays(h.on, -NOTICE_DAYS)}` : ""}`, done: !!h.noticeSentOn } : null,
      { id: "declaration", text: "Declaration of damages drafted", done: has("damages-declaration") },
      h.sumCertain ? null : { id: "exhibits", text: "Hearing exhibit list drafted", done: has("hearing-exhibit-list") },
      { id: "judgment", text: "Proposed default judgment drafted", done: has("proposed-order") && drafts.some(d => d && /default judgment/i.test(str(d.title))) }
    ].filter(Boolean);
  }

  function warnings(caseData, { law: l = "US", today = todayIso() } = {}) {
    const h = state(caseData), s = summary(caseData, { today }), r = law(l), path = caseData.defaultPath || {}, out = [];
    if (!path.entered) out.push("Damages come after the default is entered. See They didn't answer for that step.");
    if (!s.count) out.push("Add each damages item in Damages, with the exhibit page behind it.");
    if (s.unsupported.length) out.push(`${s.unsupported.length} item${s.unsupported.length === 1 ? " has" : "s have"} no exhibit or witness: ${s.unsupported.slice(0, 4).map(i => i.description || i.category).join("; ")}${s.unsupported.length > 4 ? "; …" : ""}. Unproved items are usually left out.`);
    if (h.sumCertain) out.push(`If the amount is a sum certain (computed from a contract, invoice or account), the clerk may enter judgment without a hearing (${r.clerk}). Amounts for pain, distress or other judgment calls aren't a sum certain.`);
    else if (!h.on) out.push(`Damages that aren't a fixed sum are proved to the court, usually at a hearing (${r.proof}). Ask the clerk or the judge's staff how to get a hearing date.`);
    if (h.appeared && h.on && !h.noticeSentOn) {
      const due = addDays(h.on, -NOTICE_DAYS);
      out.push(federal(l) ? `${r.notice}. ${due < today ? `That was due ${due}.` : `Send it by ${due}.`}` : `${r.notice}, and send it early in writing even if it isn't required.`);
    }
    if (!path.military) out.push("File the military-service affidavit or declaration before judgment; the court can't enter a default judgment without it.");
    out.push("Bring originals and copies of every exhibit, and be ready to say how each amount was figured. This is information, not legal advice.");
    return out;
  }

  /** The declaration of damages: each item, what proves it, and the total */
  function declarationHtml(caseData, { declarant = "", law: l = "US", today = todayIso() } = {}) {
    const s = summary(caseData, { today }), list = items(caseData), money = D().money, r = law(l), who = esc(declarant || state(caseData).declarant || "[name]");
    const cell = "border: 1px solid #000; padding: 4px 6px;";
    let n = 1;
    const P = t => `<p style="text-indent: 0.5in;">${n++}. ${t}</p>`;
    return [
      `<p>I, ${who}, ${r.oath ? "declare" : "being duly sworn, state"}:</p>`,
      P("I am over eighteen and have personal knowledge of the facts in this declaration."),
      P("As a result of the conduct alleged in the complaint, I suffered the following damages:"),
      `<table style="border-collapse: collapse; width: 100%; line-height: 1.4;"><tr><th style="${cell}">Item</th><th style="${cell}">Date</th><th style="${cell}">Proof</th><th style="${cell}">Amount</th></tr>${list.map(i => `<tr><td style="${cell}">${esc(i.description || i.category)}</td><td style="${cell}">${esc(i.date)}</td><td style="${cell}">${esc(i.proof === "exhibit" ? i.by : i.proof === "testimony" ? `Testimony of ${i.by}` : "")}</td><td style="${cell} text-align: right;">${money(i.amount)}</td></tr>`).join("")}</table>`,
      P(`The damages total ${money(s.principal)}${s.interest ? `, plus prejudgment interest of ${money(s.interest)}` : ""}${s.costs ? `, plus court costs of ${money(s.costs)}` : ""}, for a total of ${money(s.total)}.`),
      P("True copies of the documents listed above are attached or filed with this declaration."),
      r.oath ? `<p>${esc(r.oath)}</p><p>Executed on ______________.</p><p style="margin-top: 24pt;">______________________________<br>${who}</p>`
        : `<p style="margin-top: 24pt;">______________________________<br>${who}</p><p>Sworn to and subscribed before me this ____ day of ______________, 20___.<br><br>______________________________<br>Notary Public</p>`
    ].join("\n");
  }

  /** The exhibits the hearing will use, in the order they back the items */
  function exhibitListHtml(caseData) {
    const seen = new Set(), rows = [];
    items(caseData).filter(i => i.proof === "exhibit").forEach(i => { const key = i.by.replace(/,?\s*Pg.*$/i, ""); if (!seen.has(key)) { seen.add(key); rows.push({ exhibit: key, item: i.description || i.category }); } else rows.find(r => r.exhibit === key).item += `; ${i.description || i.category}`; });
    const cell = "border: 1px solid #000; padding: 4px 6px;";
    return `<table style="border-collapse: collapse; width: 100%; line-height: 1.4;"><tr><th style="${cell}">No.</th><th style="${cell}">Exhibit</th><th style="${cell}">Shows</th><th style="${cell}">Offered</th><th style="${cell}">Admitted</th></tr>${rows.map((r, i) => `<tr><td style="${cell}">${i + 1}</td><td style="${cell}">${esc(r.exhibit)}</td><td style="${cell}">${esc(r.item)}</td><td style="${cell}"></td><td style="${cell}"></td></tr>`).join("") || `<tr><td style="${cell}" colspan="5">[No exhibits cited yet]</td></tr>`}</table>`;
  }

  /** The body of a proposed default judgment with the amounts */
  function judgmentHtml(caseData, { plaintiff = "Plaintiff", defendant = "Defendant", today = todayIso() } = {}) {
    const s = summary(caseData, { today }), h = state(caseData), path = caseData.defaultPath || {}, money = D().money, P = t => `<p style="text-indent: 0.5in;">${t}</p>`;
    return [
      P(`${esc(defendant)} was served and failed to plead or otherwise defend, and default was entered${path.entered ? ` on ${esc(path.entered)}` : ""}. ${h.sumCertain ? "The amount claimed is a sum certain shown by the declaration and documents filed." : `The Court ${h.on ? `heard evidence on damages on ${esc(h.on)}` : "has considered the evidence on damages"}.`} The Court finds that ${esc(defendant)} is not in military service, as shown by the affidavit or declaration filed.`),
      P(`It is ORDERED that judgment is entered for ${esc(plaintiff)} and against ${esc(defendant)} in the amount of ${money(s.principal)} in damages${s.interest ? `, ${money(s.interest)} in prejudgment interest` : ""}${s.costs ? `, and ${money(s.costs)} in costs` : ""}, for a total of ${money(s.total)}, with post-judgment interest at the legal rate until paid.`),
      P("SO ORDERED this ____ day of ______________, 20___."),
      `<p style="margin-top: 36pt;">______________________________<br>Judge</p>`
    ].join("\n");
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const h = state(caseData), out = [];
    if (h.on && h.on >= today && !h.sumCertain) out.push({ id: "default-damages-hearing", type: "event", kind: "default-hearing", title: "Hearing on damages after default", due: h.on,
      rule: "The date the court set", steps: ["Bring the declaration, the exhibits with copies, and the proposed judgment.", "Be ready to explain how each amount was figured."], servedOn: "", method: "", count: 1, done: false });
    if (h.on && h.appeared && !h.noticeSentOn && !h.sumCertain && federal(lawOf(caseData))) out.push({ id: "default-damages-notice", type: "filing", kind: "default-hearing-notice", title: "Send notice of the damages hearing", due: addDays(h.on, -NOTICE_DAYS),
      rule: `At least ${NOTICE_DAYS} days before the hearing when the party has appeared (Rule 55(b)(2))`, steps: ["Send written notice of the hearing to the defaulted party.", "Keep proof of how and when it was sent."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { RULES, NOTICE_DAYS, state, set, items, summary, checklist, warnings, declarationHtml, exhibitListHtml, judgmentHtml, deadlineEntries };
});
