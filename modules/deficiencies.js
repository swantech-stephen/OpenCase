// Discovery deficiency tracker (issue #274): how the other side answered each of OUR interrogatories, requests for
// production and requests for admission: complete, incomplete, evasive, objections only, or no response at all.
// The app suggests a status from the response's wording (and the AI can suggest one too); the user decides. The
// deficient ones flow into a meet-and-confer letter and a motion to compel. Pure logic shared by the browser and tests.
//
//   item.deficiency = { status, note, at }          the user's decision on one request
//   item.deficiencySuggestion = { status, reason }  the AI's suggestion, until the user accepts or dismisses it
//
//   Deficiencies.STATUSES                    ->  { complete, incomplete, evasive, objection, none } labels
//   Deficiencies.rows(caseData, { today })   ->  [{ key, kind, label, number, text, response, status, decided, auto, suggestion, note, due }]
//   Deficiencies.auto(kind, item, opts)      ->  { status, reason } read from the response's wording ("" when it can't tell)
//   Deficiencies.set(caseData, key, { status, note })
//   Deficiencies.suggest(caseData, key, { status, reason }) / accept(caseData, key) / dismiss(caseData, key)
//   Deficiencies.deficient(caseData, opts)   ->  (opts.readOnly: never adds ids to the case) rows whose status (the user's, else the automatic one) is a deficiency
//   Deficiencies.ruleFor(jurisdictionId)     ->  { compel, evasive, conference } citations
//   Deficiencies.problemText(row)            ->  one sentence on what's wrong, for the letter and the motion
//   Deficiencies.late(caseData, { law })      ->  (#645) rows whose response was served after it was due:
//                                               [{ ...row, late: { respondedOn, due, daysLate, objections, extended, rule, text } }]
//   Deficiencies.setRespondedOn(caseData, key, date) -> the date their response was served (item.respondedOn), "" clears it
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Deficiencies = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const corr = () => (isNode ? require("./correspondence") : self.Correspondence);
  const resp = () => (isNode ? require("./discovery-response") : self.DiscoveryResponse);
  const prod = () => (isNode ? require("./their-production") : self.TheirProduction);
  const str = v => (v == null ? "" : String(v));

  const STATUSES = {
    complete: "Complete",
    incomplete: "Incomplete",
    evasive: "Evasive",
    objection: "Objections only",
    none: "No response"
  };
  const DEFICIENT = new Set(["incomplete", "evasive", "objection", "none"]);
  const KIND_NAMES = { interrogatories: "Interrogatory", documentRequests: "Request for Production", admissions: "Request for Admission" };

  // Rule citations. Georgia and federal courts both treat an evasive or incomplete answer as a failure to answer.
  const RULES = {
    US: { compel: "Fed. R. Civ. P. 37(a)", evasive: "Fed. R. Civ. P. 37(a)(4)", conference: "Fed. R. Civ. P. 37(a)(1)" },
    GA: { compel: "O.C.G.A. § 9-11-37(a)", evasive: "O.C.G.A. § 9-11-37(a)(3)", conference: "Uniform Superior Court Rule 6.4(B)" }
  };
  // A late response (#645). Objections in an untimely answer can be waived, and an unanswered request for admission
  // can stand admitted. Courts can excuse lateness for good cause, so the app says "may", never "is".
  const LATE_RULES = {
    US: {
      interrogatories: { rule: "Fed. R. Civ. P. 33(b)(4)", text: "Any ground for objection not stated in a timely objection is waived unless the court, for good cause, excuses the failure." },
      documentRequests: { rule: "Fed. R. Civ. P. 34(b)(2); 37(d)(2)", text: "Many courts treat objections served after the response deadline as waived, and a failure to respond is not excused because the request was objectionable." },
      admissions: { rule: "Fed. R. Civ. P. 36(a)(3)", text: "A matter is admitted unless a written answer or objection is served within the time allowed; the court can permit withdrawal under Rule 36(b)." }
    },
    GA: {
      interrogatories: { rule: "O.C.G.A. § 9-11-37(d)", text: "A failure to respond may not be excused on the ground that the discovery was objectionable unless a protective order was sought." },
      documentRequests: { rule: "O.C.G.A. § 9-11-37(d)", text: "A failure to respond may not be excused on the ground that the discovery was objectionable unless a protective order was sought." },
      admissions: { rule: "O.C.G.A. § 9-11-36(a)(2)", text: "A matter is admitted unless a written answer or objection is served within the time allowed; the court can permit withdrawal under § 9-11-36(b)." }
    }
  };
  const lateRuleFor = (law, kind) => (LATE_RULES[str(law).toUpperCase()] || LATE_RULES.US)[kind] || { rule: "", text: "" };

  const ruleFor = id => RULES[str(id).toUpperCase()] || { compel: "", evasive: "", conference: "" };

  const WAIVER = /\b(?:subject to|without waiving|notwithstanding)\b/i;
  const OBJECTS = /\bobject(?:s|ion|ions|ed)?\b/i;

  /** What the response's wording suggests, without any AI */
  function auto(kind, item, { deadline, received } = {}) {
    const text = str(item.response).trim();
    const st = resp().statusOf(kind, item);
    if (!text && st === "Pending") {
      if (deadline && deadline.state === "overdue") return { status: "none", reason: `No response; it was due ${resp().formatDate(deadline.due)}.` };
      return { status: "", reason: deadline && deadline.due ? `Not due until ${resp().formatDate(deadline.due)}.` : "No response yet." };
    }
    const objectionOnly = (st === "Objection" || OBJECTS.test(text)) && !WAIVER.test(text) && (st === "Objection" || text.length < 600);
    if (objectionOnly && (st === "Objection" || /^\s*\W*\s*(?:defendant|plaintiff|respondent|petitioner|responding party)?\s*\w*\s*object/i.test(text))) {
      return { status: "objection", reason: "Only objections; no answer or documents." };
    }
    if (kind === "admissions" && /\b(?:lacks?|without|insufficient)\b[^.]{0,40}\b(?:knowledge|information)\b/i.test(text) && !/reasonable inquiry/i.test(text)) {
      return { status: "evasive", reason: "Claims lack of knowledge without saying a reasonable inquiry was made." };
    }
    if (/\b(?:will (?:be )?supplement|to be supplemented|investigation (?:is )?(?:continu|ongoing)|discovery (?:is )?(?:continu|ongoing)|will (?:be )?produce[ds]?|to be produced|at a later (?:date|time))\b/i.test(text)) {
      return { status: "incomplete", reason: "Promises more later instead of answering now." };
    }
    if (/^\s*(?:see|refer to)\b/i.test(text) && kind === "interrogatories") {
      return { status: "evasive", reason: "Points elsewhere instead of answering the question." };
    }
    if (kind === "documentRequests" && st === "Produced" && received && !received.length) {
      return { status: "incomplete", reason: "Says documents are produced, but none have been received for this request." };
    }
    if (WAIVER.test(text) && OBJECTS.test(text)) return { status: "", reason: "Answered subject to objections: check whether anything is withheld." };
    return { status: "", reason: "" };
  }

  function rows(caseData, { today, readOnly = false } = {}) {
    const R = resp();
    const days = R.responseDays((caseData && caseData.caseInfo) || {});
    const received = new Map();
    try { prod().status(caseData, { today }).forEach(s => received.set(s.index, s.received)); } catch { /* no productions yet */ }
    return corr().requests(caseData, { readOnly }).filter(r => r.ours).map(r => {
      const item = r.item;
      const st = R.statusOf(r.kind, item);
      const deadline = R.deadline({ servedOn: item.servedOn, days, responded: st !== "Pending" || !!str(item.response).trim(), today, extendedTo: item.extendedTo });
      const index = r.kind === "documentRequests" ? (caseData.documentRequests || []).indexOf(item) : -1;
      const a = auto(r.kind, item, { deadline, received: index >= 0 ? received.get(index) : undefined });
      const d = item.deficiency && STATUSES[item.deficiency.status] ? item.deficiency : null;
      const s = item.deficiencySuggestion && STATUSES[item.deficiencySuggestion.status] ? item.deficiencySuggestion : null;
      return {
        key: r.key, kind: r.kind, label: r.label.replace(/^Our /, ""), number: r.number, text: r.text,
        response: str(item.response).trim(), responseStatus: st,
        status: d ? d.status : a.status, decided: !!d, auto: a, suggestion: s, note: d ? str(d.note) : "",
        due: deadline && deadline.due ? deadline.due : "",
        respondedOn: R.parseDate(item.respondedOn) || "", extended: !!(deadline && deadline.extended)
      };
    });
  }

  const itemOf = (caseData, key) => { const r = corr().requests(caseData).find(x => x.key === key && x.ours); return r ? r.item : null; };

  function set(caseData, key, { status, note } = {}) {
    const item = itemOf(caseData, key);
    if (!item) return false;
    if (!status) { delete item.deficiency; return true; }
    if (!STATUSES[status]) return false;
    item.deficiency = { status, note: str(note).trim().slice(0, 1000), at: new Date().toISOString() };
    delete item.deficiencySuggestion;
    return true;
  }

  function suggest(caseData, key, { status, reason } = {}) {
    const item = itemOf(caseData, key);
    if (!item || !STATUSES[status]) return false;
    item.deficiencySuggestion = { status, reason: str(reason).trim().slice(0, 600) };
    return true;
  }
  function accept(caseData, key) {
    const item = itemOf(caseData, key);
    const s = item && item.deficiencySuggestion;
    if (!s) return false;
    return set(caseData, key, { status: s.status, note: s.reason });
  }
  function dismiss(caseData, key) {
    const item = itemOf(caseData, key);
    if (!item || !item.deficiencySuggestion) return false;
    delete item.deficiencySuggestion;
    return true;
  }

  const deficient = (caseData, opts) => rows(caseData, opts).filter(r => DEFICIENT.has(r.status));

  function problemText(row) {
    const base = {
      none: row.due ? `No response has been served, though it was due ${resp().formatDate(row.due)}.` : "No response has been served.",
      objection: "Only objections were served; there is no answer and nothing produced.",
      evasive: "The response is evasive: it does not fairly meet the substance of the request.",
      incomplete: "The response is incomplete."
    }[row.status] || "";
    const why = row.note || (row.decided ? "" : row.auto.reason);
    return `${base}${why && !base.includes(why) ? ` ${why.replace(/\s+$/, "")}${/[.!?]$/.test(why.trim()) ? "" : "."}` : ""}`.trim();
  }

  /** Rows whose response was served after its due date, with what that may mean under the court's rules */
  function late(caseData, { law = "US", today, readOnly = false } = {}) {
    const R = resp();
    return rows(caseData, { today, readOnly }).filter(r => r.respondedOn && r.due && r.respondedOn > r.due).map(r => {
      const lr = lateRuleFor(law, r.kind);
      const objections = OBJECTS.test(r.response);
      const daysLate = R.daysBetween(r.due, r.respondedOn);
      const head = `Their response was served ${R.formatDate(r.respondedOn)}, ${daysLate} day${daysLate === 1 ? "" : "s"} after it was due (${R.formatDate(r.due)}${r.extended ? ", as extended" : ""}).`;
      const tail = r.kind === "admissions" ? " The matter may stand admitted." : objections ? " Its objections may have been waived." : "";
      return { ...r, late: { respondedOn: r.respondedOn, due: r.due, daysLate, objections, extended: r.extended, rule: lr.rule, ruleText: lr.text, text: `${head}${tail}` } };
    });
  }

  function setRespondedOn(caseData, key, date) {
    const item = itemOf(caseData, key);
    if (!item) return false;
    const d = resp().parseDate(date);
    if (!d) { delete item.respondedOn; return true; }
    item.respondedOn = d;
    return true;
  }

  const kindName = kind => KIND_NAMES[kind] || "Request";

  return { STATUSES, DEFICIENT, KIND_NAMES, auto, rows, set, suggest, accept, dismiss, deficient, ruleFor, problemText, kindName, late, setRespondedOn, lateRuleFor };
});
