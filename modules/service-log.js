// Service of process and papers (issue #312): who was served with each paper, how, by whom, when and where, with the
// return of service or affidavit attached as an exhibit. Flags parties never served with the complaint and
// discovery with no recorded service; fills a proof of service from the record; and service on us feeds the
// deadline engine (DeadlineRules), since that date starts the clock.
//
//   caseData.service = [{ id, paper, kind, party, direction: "by-us" | "on-us", method, on, by, where, proof (exhibit uid), note }]
//
// Pure logic with no DOM code, shared by the browser (window.ServiceLog) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ServiceLog = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const mockTrial = () => (isNode ? require("./mock-trial") : self.MockTrial);
  const partySide = () => (isNode ? require("./party-side") : self.PartySide);
  const str = v => (v == null ? "" : String(v));
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /** Ways a paper is served; "deadline" is the matching DeadlineRules method, for papers served on us */
  const METHODS = [
    { id: "personal", label: "Personal delivery", text: "by handing a copy to the person", deadline: "hand" },
    { id: "substitute", label: "Left at their home with a resident", text: "by leaving a copy at their dwelling with a person of suitable age who lives there", deadline: "hand" },
    { id: "agent", label: "Their registered agent or attorney", text: "by delivering a copy to their registered agent or attorney", deadline: "hand" },
    { id: "mail", label: "First-class mail", text: "by first-class U.S. mail, postage prepaid", deadline: "mail" },
    { id: "certified", label: "Certified mail", text: "by certified U.S. mail, return receipt requested", deadline: "mail" },
    { id: "electronic", label: "E-filing system or email", text: "electronically, through the court's e-filing system or by email as agreed", deadline: "electronic" },
    { id: "publication", label: "Publication (court order)", text: "by publication as the court ordered", deadline: "" },
    { id: "waiver", label: "Waiver of service signed", text: "by their signed waiver of service", deadline: "" },
    { id: "clerk", label: "Left with the clerk", text: "by leaving a copy with the clerk of court", deadline: "clerk" }
  ];
  const methodOf = id => METHODS.find(m => m.id === id) || null;

  /** The kinds of paper: the complaint and summons start the case; the rest match the discovery lists */
  const KINDS = [
    { id: "complaint", label: "Complaint and summons" },
    { id: "interrogatories", label: "Interrogatories" },
    { id: "documentRequests", label: "Requests for production" },
    { id: "timeline", label: "Requests for admission" },
    { id: "motion", label: "Motion or brief" },
    { id: "subpoena", label: "Subpoena" },
    { id: "other", label: "Other paper" }
  ];
  const kindOf = id => KINDS.find(k => k.id === id) || KINDS[KINDS.length - 1];

  const list = caseData => (Array.isArray(caseData.service) ? caseData.service : (caseData.service = []));
  const isoOf = v => ((typeof module === "object" && module.exports) ? require("./date-input") : self.DateInput).iso(v);   // 3/3/2026, March 3, 2026…

  function clean(fields) {
    const kind = kindOf(fields.kind).id;
    return {
      paper: str(fields.paper).trim().slice(0, 300) || kindOf(kind).label,
      kind,
      party: str(fields.party).trim().slice(0, 200),
      direction: fields.direction === "on-us" ? "on-us" : "by-us",
      method: methodOf(fields.method) ? fields.method : "",
      on: isoOf(fields.on),
      by: str(fields.by).trim().slice(0, 200),
      where: str(fields.where).trim().slice(0, 300),
      proof: str(fields.proof || ""),
      note: str(fields.note).trim().slice(0, 2000)
    };
  }

  function add(caseData, fields) {
    const c = clean(fields);
    if (!c.party) return { error: "Name who was served." };
    const n = list(caseData).reduce((m, e) => Math.max(m, Number(str(e.id).replace(/\D/g, "")) || 0), 0) + 1;
    const entry = { id: `S${n}`, ...c };
    list(caseData).push(entry);
    return { entry };
  }
  function edit(caseData, id, fields) {
    const entry = list(caseData).find(e => e.id === id);
    if (!entry) return { error: `No service record ${id}.` };
    const c = clean({ ...entry, ...fields });
    if (!c.party) return { error: "Name who was served." };
    Object.assign(entry, c);
    return { entry };
  }
  function remove(caseData, id) {
    const i = list(caseData).findIndex(e => e.id === id);
    if (i < 0) return false;
    list(caseData).splice(i, 1);
    return true;
  }

  const weArePlaintiff = caseData => partySide().ourSide(caseData.partyRole) === partySide().PLAINTIFF;
  /** The parties on the other side, from the caption (a/k/a names kept as one party) */
  function otherParties(caseData) {
    const info = caseData.caseInfo || {};
    const raw = weArePlaintiff(caseData) ? info.defendant : info.plaintiff;
    return mockTrial().parseParties(raw || "").map(p => p.name);
  }
  // The same party: the same name, or one name's words all in the other ("Acme" and "Acme Holdings, LLC",
  // "Robert Jones" and "Robert T. Jones"), never just a few letters inside a word ("Al" isn't "Alan Smith")
  const sameParty = (a, b) => {
    const w = v => str(v).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(x => x && !/^(llc|inc|corp|co|ltd|lp|llp|pc|pa|the|and)$/.test(x));
    const x = w(a), y = w(b);
    if (!x.length || !y.length) return false;
    if (x.join("") === y.join("")) return true;
    const [short, long] = x.length <= y.length ? [x, y] : [y, x];
    return short.every(t => long.includes(t));
  };

  /** What's missing: parties we sued with no recorded service of the complaint; their papers and ours with no service date */
  function gaps(caseData) {
    const out = [];
    const entries = list(caseData);
    if (weArePlaintiff(caseData)) {
      for (const party of otherParties(caseData)) {
        const served = entries.some(e => e.direction === "by-us" && e.kind === "complaint" && sameParty(e.party, party));
        if (!served) out.push({ type: "unserved-party", party, text: `${party}: no service of the complaint and summons recorded.` });
      }
    }
    for (const kind of ["interrogatories", "documentRequests", "timeline"]) {
      const items = Array.isArray(caseData[kind]) ? caseData[kind] : [];
      const label = kindOf(kind).label.toLowerCase();
      const theirs = items.filter(i => i && partySide().isTheirs(i, caseData.partyRole) && !isoOf(i.servedOn) && (kind !== "timeline" || i.number || i.requestSource || i.servedBy));
      const ours = items.filter(i => i && kind !== "timeline" && partySide().isOurs(i, caseData.partyRole) && !isoOf(i.servedOn));
      if (theirs.length) out.push({ type: "their-unrecorded", kind, count: theirs.length, text: `${theirs.length} of their ${label} have no service date, so no response deadline can be counted.` });
      if (ours.length) out.push({ type: "our-unrecorded", kind, count: ours.length, text: `${ours.length} of our ${label} have no recorded service, so their response deadline is unknown.` });
    }
    entries.forEach(e => {
      if (!e.on) out.push({ type: "no-date", id: e.id, text: `${e.id} (${e.paper} on ${e.party}) has no date of service.` });
      else if (e.direction === "by-us" && e.kind === "complaint" && !e.proof) out.push({ type: "no-proof", id: e.id, text: `${e.id}: no return of service or affidavit attached for ${e.party}.` });
    });
    return out;
  }

  /**
   * What recording this service changes elsewhere: service on us of the complaint sets when our answer is due;
   * service of discovery (either way) dates the items of that kind that have no service date yet.
   * Returns { complaintServedOn?, items: [{ kind, indexes, servedOn, method }] }
   */
  function deadlineUpdates(caseData, entry) {
    const out = { items: [] };
    if (!entry.on) return out;
    const m = methodOf(entry.method);
    if (entry.direction === "on-us" && entry.kind === "complaint") out.complaintServedOn = entry.on;
    if (["interrogatories", "documentRequests", "timeline"].includes(entry.kind)) {
      const items = Array.isArray(caseData[entry.kind]) ? caseData[entry.kind] : [];
      const mine = i => entry.direction === "on-us" ? partySide().isTheirs(i, caseData.partyRole) : partySide().isOurs(i, caseData.partyRole);
      const indexes = items.map((i, idx) => (i && mine(i) && !isoOf(i.servedOn) ? idx : -1)).filter(i => i >= 0);
      if (indexes.length) out.items.push({ kind: entry.kind, indexes, servedOn: entry.on, method: m && m.deadline ? m.deadline : undefined });
    }
    return out;
  }

  /** A proof (certificate) of service filled from one record, for the user to check against their court's form */
  /**
   * The tracking number and dates read off an envelope or mail receipt (OCR text): { tracking, carrier, dates: [iso] }.
   * USPS numbers are 20 to 22 digits (certified mail starts 70, 92, 93, 94 or 95); UPS starts 1Z.
   */
  function mailClues(text) {
    const t = str(text);
    const out = { tracking: "", carrier: "", dates: [] };
    const ups = t.match(/\b1Z[0-9A-Z]{16}\b/i);
    const usps = t.replace(/(\d)[ \t]+(?=\d)/g, "$1").match(/\b(?:7\d|9[2-5])\d{18,20}\b/);
    if (usps) Object.assign(out, { tracking: usps[0], carrier: "USPS" });
    else if (ups) Object.assign(out, { tracking: ups[0].toUpperCase(), carrier: "UPS" });
    const seen = new Set();
    const pats = [/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, /\b(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)[A-Z]*\.?\s+\d{1,2},?\s+\d{4}\b/gi, /\b\d{1,2}\s+(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\.?\s+\d{4}\b/gi, /\b\d{4}-\d{2}-\d{2}\b/g];
    for (const re of pats) for (const m of t.match(re) || []) {
      const iso = isoOf(m.replace(/(\d{1,2})\s+([A-Za-z]+)\.?\s+(\d{4})/, "$2 $1, $3"));
      if (iso && !seen.has(iso)) { seen.add(iso); out.dates.push(iso); }
    }
    return out;
  }

  /**
   * The deadline a paper served on us starts, for the person to add: { what, due, steps } or null. Only for papers
   * with a known response period (the complaint and the discovery requests); motions vary by court and kind.
   */
  function suggestDeadline(caseData, entry) {
    if (!entry || entry.direction !== "on-us" || !entry.on) return null;
    const rules = isNode ? require("./deadline-rules") : self.DeadlineRules;
    const kind = entry.kind === "complaint" ? "answer" : ["interrogatories", "documentRequests", "timeline"].includes(entry.kind) ? entry.kind : "";
    if (!kind || !rules) return null;
    const period = rules.periodFor(caseData, kind);
    const m = methodOf(entry.method);
    const method = m && m.deadline ? m.deadline : "";
    const got = rules.compute({ servedOn: entry.on, ...period, method, extra: method ? rules.extraFor(caseData, method) : { days: 0 } });
    if (!got) return null;
    const what = kind === "answer" ? "Answer the complaint" : `Respond to the ${kindOf(entry.kind).label.toLowerCase()}${entry.party ? ` from ${entry.party}` : ""}`;
    return { what, due: got.due, steps: got.steps };
  }

  function proofHtml(caseData, entry, { signer = "", labelOf = () => "" } = {}) {
    const info = caseData.caseInfo || {};
    const m = methodOf(entry.method);
    const when = entry.on ? new Date(`${entry.on}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : "____________";
    const proof = entry.proof ? labelOf(entry.proof) : "";
    return `<h1>Proof of service</h1>
      <p class="ps-caption">${esc(info.court || "")}<br>${esc(info.plaintiff || "")} v. ${esc(info.defendant || "")}${info.caseNumber ? `<br>Case No. ${esc(info.caseNumber)}` : ""}</p>
      <p>I, ${esc(entry.by || signer || "____________________")}, certify that on ${esc(when)} I served a copy of the <strong>${esc(entry.paper)}</strong> on <strong>${esc(entry.party)}</strong> ${esc(m ? m.text : "by ____________________")}${entry.where ? `, at ${esc(entry.where)}` : ""}.</p>
      ${proof ? `<p>The return of service is attached as ${esc(proof)}.</p>` : ""}
      ${entry.note ? `<p>${esc(entry.note)}</p>` : ""}
      <p>I declare under penalty of perjury that the foregoing is true and correct.</p>
      <p class="ps-sign">Date: ____________<br><br>______________________________<br>${esc(entry.by || signer || "Signature")}</p>
      <p class="ps-note">Filled in from your service record. Many courts require their own proof of service form, and who may serve papers depends on the court's rules: check before you file.</p>`;
  }

  return { METHODS, KINDS, methodOf, kindOf, list, add, edit, remove, otherParties, gaps, deadlineUpdates, mailClues, suggestDeadline, proofHtml, sameParty };
});
