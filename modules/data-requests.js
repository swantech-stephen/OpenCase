// Personal data requests (#892). Ask a company for the data it holds about you (for evidence, or to see what it
// collected), or to delete, correct or stop selling it, under a state privacy law or the GDPR, and track the
// response clock, the extension and the appeal. Kept as:
//
//   caseData.dataRequests = { items: [{ id, company, contact, law, kind: access|delete|correct|optout|portability,
//     sentOn, method, extendedOn, answeredOn, result: complete|partial|denied|none, appealedOn, notes }] }
//
// Pure logic with no DOM code, shared by the browser (window.DataRequests) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.DataRequests = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const ms = d => Date.parse(`${d}T12:00:00Z`);
  const addDays = (d, n) => new Date(ms(d) + n * 86400000).toISOString().slice(0, 10);
  const addMonths = (d, n) => { const x = new Date(ms(d)); x.setUTCMonth(x.getUTCMonth() + n); return x.toISOString().slice(0, 10); };
  const longDate = d => (ISO.test(str(d)) ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }) : "");
  const id = () => Math.random().toString(36).slice(2, 10);

  // days: time to answer; extend: the most it can be extended (with notice to you); appeal: days the company has to
  // answer an appeal of a refusal (0 = the law has no appeal step). months: GDPR counts in months.
  const LAWS = {
    ccpa: { label: "California (CCPA/CPRA)", cite: "Cal. Civ. Code § 1798.130", days: 45, extend: 45, appeal: 0, regulator: "California Privacy Protection Agency or the California Attorney General" },
    va: { label: "Virginia (VCDPA)", cite: "Va. Code § 59.1-577", days: 45, extend: 45, appeal: 60, regulator: "Virginia Attorney General" },
    co: { label: "Colorado (CPA)", cite: "Colo. Rev. Stat. § 6-1-1306", days: 45, extend: 45, appeal: 45, regulator: "Colorado Attorney General" },
    ct: { label: "Connecticut (CTDPA)", cite: "Conn. Gen. Stat. § 42-518", days: 45, extend: 45, appeal: 60, regulator: "Connecticut Attorney General" },
    tx: { label: "Texas (TDPSA)", cite: "Tex. Bus. & Com. Code § 541.052", days: 45, extend: 45, appeal: 60, regulator: "Texas Attorney General" },
    or: { label: "Oregon (OCPA)", cite: "Or. Rev. Stat. § 646A.576", days: 45, extend: 45, appeal: 45, regulator: "Oregon Attorney General" },
    ut: { label: "Utah (UCPA)", cite: "Utah Code § 13-61-203", days: 45, extend: 45, appeal: 0, regulator: "Utah Division of Consumer Protection" },
    gdpr: { label: "EU or UK (GDPR)", cite: "GDPR Art. 12(3) and 15", months: 1, extendMonths: 2, appeal: 0, regulator: "the data protection authority where you live" },
    other: { label: "Other or not sure", cite: "", days: 45, extend: 45, appeal: 0, regulator: "your state attorney general's consumer protection office" }
  };
  const KINDS = { access: "Send me my data", delete: "Delete my data", correct: "Correct my data", optout: "Stop selling or sharing my data", portability: "Send my data in a usable file" };
  const RESULT = { complete: "Sent everything or did it", partial: "Did part of it", denied: "Refused", none: "Says it has no data" };

  const clean = x => ({ id: str(x.id) || id(), company: str(x.company).slice(0, 300), contact: str(x.contact).slice(0, 500), law: LAWS[x.law] ? x.law : "other",
    kind: KINDS[x.kind] ? x.kind : "access", sentOn: ISO.test(str(x.sentOn)) ? str(x.sentOn) : "", method: str(x.method).slice(0, 200),
    extendedOn: ISO.test(str(x.extendedOn)) ? str(x.extendedOn) : "", answeredOn: ISO.test(str(x.answeredOn)) ? str(x.answeredOn) : "",
    result: RESULT[x.result] ? x.result : "", appealedOn: ISO.test(str(x.appealedOn)) ? str(x.appealedOn) : "", notes: str(x.notes).slice(0, 2000) });
  function list(caseData) {
    const t = caseData && caseData.dataRequests && typeof caseData.dataRequests === "object" ? caseData.dataRequests : {};
    return (Array.isArray(t.items) ? t.items : []).filter(x => x && typeof x === "object").map(clean);
  }
  const save = (caseData, items) => { caseData.dataRequests = { items }; return items; };
  function check(f) {
    for (const k of ["sentOn", "extendedOn", "answeredOn", "appealedOn"]) if (k in f && str(f[k]) && !ISO.test(str(f[k]))) return `${k} should be YYYY-MM-DD.`;
    if ("law" in f && str(f.law) && !LAWS[f.law]) return `law is one of: ${Object.keys(LAWS).join(", ")}.`;
    if ("kind" in f && str(f.kind) && !KINDS[f.kind]) return `kind is one of: ${Object.keys(KINDS).join(", ")}.`;
    if ("result" in f && str(f.result) && !RESULT[f.result]) return `result is one of: ${Object.keys(RESULT).join(", ")}.`;
    return "";
  }
  function add(caseData, f = {}) {
    if (!str(f.company)) return { error: "Name the company." };
    const bad = check(f); if (bad) return { error: bad };
    const items = list(caseData), r = clean({ ...f, id: "" });
    items.push(r); save(caseData, items);
    return { request: r };
  }
  function edit(caseData, rid, f = {}) {
    const items = list(caseData), i = items.findIndex(x => x.id === rid);
    if (i < 0) return { error: `No request ${rid}.` };
    const bad = check(f); if (bad) return { error: bad };
    const r = clean({ ...items[i], ...f, id: rid });
    if (!r.company) return { error: "A request needs the company." };
    items[i] = r; save(caseData, items);
    return { request: r };
  }
  function remove(caseData, rid) {
    const items = list(caseData), n = items.length, out = items.filter(x => x.id !== rid);
    if (out.length === n) return { error: `No request ${rid}.` };
    save(caseData, out);
    return { removed: rid };
  }

  /** When the answer is due: from sentOn, longer if the company said it needs an extension */
  function due(r) {
    if (!r.sentOn) return "";
    const L = LAWS[r.law];
    if (L.months) return addMonths(r.sentOn, L.months + (r.extendedOn ? L.extendMonths : 0));
    return addDays(r.sentOn, L.days + (r.extendedOn ? L.extend : 0));
  }
  function status(r, { today = todayIso() } = {}) {
    const L = LAWS[r.law], d = due(r);
    if (!r.sentOn) return { stage: "draft", due: "", text: "Not sent yet. Send it the way the company's privacy policy says (a web form or a privacy email) and record the date." };
    if (r.appealedOn) { const by = L.appeal ? addDays(r.appealedOn, L.appeal) : ""; return { stage: "appeal", due: by, text: by ? `Appealed. The company should answer by ${by}; if it doesn't, or refuses again, you can complain to the ${L.regulator}.` : "Appealed." }; }
    if (r.answeredOn || r.result) {
      if (r.result === "complete") return { stage: "done", due: "", text: "Answered in full." };
      const late = r.answeredOn && d && r.answeredOn > d ? ` It answered late (due ${d}).` : "";
      return { stage: "answered", due: "", text: `${RESULT[r.result] || "Answered"}.${late}${L.appeal ? ` ${L.label.split(" (")[0]} requires the company to let you appeal a refusal; ask for its appeal process.` : ""} You can also complain to the ${L.regulator}.` };
    }
    if (d < today) return { stage: "overdue", due: d, text: `No answer by ${d}. Send a follow-up, then a complaint to the ${L.regulator}.` };
    return { stage: "waiting", due: d, text: `Answer due by ${d}${r.extendedOn ? " (extended)" : ""}${L.cite ? ` (${L.cite})` : ""}.` };
  }

  /** caseOpen: there's a case or a claim this data may be evidence in */
  function warnings(caseData, { caseOpen = true } = {}) {
    const items = list(caseData), out = [];
    if (caseOpen && items.some(r => r.kind === "delete")) out.push("Asking a company to delete data can destroy evidence in your own case, and deleting it on purpose after a case is likely can be held against you (spoliation). Ask for a copy first (an access request), save it, and only then think about deletion.");
    if (items.some(r => r.law === "other")) out.push("Not every state has a privacy law that gives you these rights. If yours doesn't, many companies still answer requests from everyone; you can also use a subpoena in a lawsuit.");
    out.push("Companies may ask you to prove who you are. Send only what the request needs, and don't send your full Social Security number by email.");
    out.push("For evidence in a lawsuit, a subpoena or a request for production can reach records a privacy request doesn't. Information, not legal advice.");
    return out;
  }

  const p = s => `<p style="margin: 0 0 12pt 0;">${s}</p>`;
  const head = (r, today, subject) => p(esc(longDate(today))) + p(`${esc(r.company || "[Company]")}<br>Privacy Team${r.contact ? `<br>${esc(r.contact)}` : ""}`) + p(`<strong>Re: ${subject}</strong>`);
  const sign = (name, email) => p("Sincerely,") + p(`${esc(name || "[Your name]")}<br>${esc(email || "[Email on the account]")}<br>[Address and phone]`);
  const lawLine = L => (L.cite ? ` under ${esc(L.label.replace(/^[^(]*\(|\)$/g, "") || L.label)} (${esc(L.cite)})` : "");

  function requestHtml(caseData, rid, { name = "", email = "", today = todayIso() } = {}) {
    const r = list(caseData).find(x => x.id === rid); if (!r) return "";
    const L = LAWS[r.law];
    const ask = {
      access: "a copy of all personal information you have collected about me, the categories of sources you collected it from, the purposes for using it, and the categories of third parties you shared or sold it to, with the dates",
      portability: "a copy of the personal information I provided to you, in a portable and commonly used electronic format such as CSV or JSON",
      delete: "that you delete the personal information you have collected about me, and tell any service providers or contractors who have it to delete it too",
      correct: "that you correct the inaccurate personal information you hold about me, as described below",
      optout: "that you stop selling or sharing my personal information, including for targeted advertising and profiling"
    }[r.kind];
    const subject = { access: "Request to access my personal information", portability: "Request for a portable copy of my personal information", delete: "Request to delete my personal information", correct: "Request to correct my personal information", optout: "Request to opt out of the sale and sharing of my personal information" }[r.kind];
    return head(r, today, subject) +
      p(`I am making this request${lawLine(L)}. I request ${ask}.`) +
      (r.kind === "correct" ? p("[What is wrong, and what it should say.]") : "") +
      p("To identify my records, please use the name and email address below[, and the account or phone number ___]. If you need more to verify my identity, tell me what you need.") +
      p(`Please confirm that you received this request and answer it within the time the law allows${L.days ? ` (${L.days} days)` : L.months ? ` (one month)` : ""}. If you refuse any part of it, please tell me why, and how I can appeal.`) + sign(name, email);
  }
  function followupHtml(caseData, rid, { name = "", email = "", today = todayIso() } = {}) {
    const r = list(caseData).find(x => x.id === rid); if (!r) return "";
    return head(r, today, `Follow-up: privacy request sent ${esc(longDate(r.sentOn) || "[date]")}`) +
      p(`On ${esc(longDate(r.sentOn) || "[date]")} I sent you a request: ${esc(KINDS[r.kind].toLowerCase())}${r.method ? ` (by ${esc(r.method)})` : ""}. The time to answer ended ${esc(longDate(due(r)) || "[date]")}, and I have not received a complete answer.`) +
      p("Please answer within 10 days. If I don't hear from you, I plan to file a complaint with the " + esc(LAWS[r.law].regulator) + ".") + sign(name, email);
  }
  function appealHtml(caseData, rid, { name = "", email = "", today = todayIso() } = {}) {
    const r = list(caseData).find(x => x.id === rid); if (!r) return "";
    return head(r, today, "Appeal of your decision on my privacy request") +
      p(`On ${esc(longDate(r.sentOn) || "[date]")} I asked you to ${esc(KINDS[r.kind].toLowerCase())}. ${r.answeredOn ? `On ${esc(longDate(r.answeredOn))} you` : "You"} ${r.result === "partial" ? "did only part of it" : r.result === "none" ? "said you have no data about me" : "refused"}.`) +
      p(`I appeal that decision${lawLine(LAWS[r.law])}. [Why the answer is wrong or incomplete.] Please tell me in writing what you decide on this appeal and why, and if you deny it, how I can contact the ${esc(LAWS[r.law].regulator)}.`) + sign(name, email);
  }
  function complaintHtml(caseData, rid, { name = "", email = "", today = todayIso() } = {}) {
    const r = list(caseData).find(x => x.id === rid); if (!r) return "";
    const L = LAWS[r.law], s = status(r, { today });
    return p(esc(longDate(today))) + p(`${esc(L.regulator.replace(/^the /, "").replace(/^./, c => c.toUpperCase()))}<br>Consumer complaints`) +
      p(`<strong>Re: Complaint about ${esc(r.company || "[Company]")}: privacy request not honored</strong>`) +
      p(`On ${esc(longDate(r.sentOn) || "[date]")} I asked ${esc(r.company || "[Company]")} to ${esc(KINDS[r.kind].toLowerCase())}${L.cite ? ` (${esc(L.cite)})` : ""}${r.method ? `, by ${esc(r.method)}` : ""}.`) +
      p(s.stage === "overdue" ? `The company did not answer by ${esc(longDate(s.due))}.` : `The company ${r.result === "partial" ? "answered only in part" : r.result === "none" ? "said it has no data" : "refused"}${r.answeredOn ? ` on ${esc(longDate(r.answeredOn))}` : ""}${r.appealedOn ? `, and I appealed on ${esc(longDate(r.appealedOn))}` : ""}.`) +
      p("Copies of my request and any answers are attached. I ask that you look into this.") + sign(name, email);
  }

  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    for (const r of list(caseData)) {
      const s = status(r, { today });
      if ((s.stage === "waiting" || s.stage === "appeal") && s.due && s.due >= today)
        out.push({ id: `dsr-${r.id}-${s.stage}`, type: "response", kind: "data-request", title: `${r.company}: ${s.stage === "appeal" ? "appeal answer" : "privacy request answer"} due`, due: s.due, rule: LAWS[r.law].cite || "Privacy request", steps: ["If there's no answer by then, send the follow-up, then complain to the regulator."], servedOn: "", method: "", count: 1, done: false });
    }
    return out;
  }

  return { LAWS, KINDS, RESULT, list, add, edit, remove, due, status, warnings, requestHtml, followupHtml, appealHtml, complaintHtml, deadlineEntries };
});
