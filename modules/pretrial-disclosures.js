// Pretrial disclosures (#774). Before a federal trial each side lists the witnesses it will call and may call (with
// address and phone), the deposition testimony it will read, and its exhibits, split into those it expects to offer
// and those it may offer. Due 30 days before trial unless the court sets another date; objections to the other
// side's list are due 14 days after it is served, and most objections not made then are waived (Fed. R. Civ. P.
// 26(a)(3)). Impeachment-only witnesses and exhibits are left out. Georgia has no such rule: the pretrial order
// (Uniform Superior Court Rule 7.2) lists witnesses and exhibits, so the list is built the same way for that order.
// Built from People, Trial exhibits and Deposition designations. Kept as:
//
//   caseData.pretrialDisclosures = { trialOn, dueOn, servedOn, theirsServedOn, objectionsServedOn,
//                                    witnesses: { [personId]: "will"|"may"|"impeach"|"no" },
//                                    exhibits: { [exhibitKey]: "will"|"may"|"impeach" } }
//
// Pure logic with no DOM code, shared by the browser (window.PretrialDisclosures) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PretrialDisclosures = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const people = () => (isNode ? require("./people") : self.People);
  const trialEx = () => (isNode ? require("./trial-exhibits") : self.TrialExhibits);
  const designations = () => (isNode ? require("./depo-designations") : self.DepoDesignations);
  const disclosures = () => (isNode ? require("./initial-disclosures") : self.InitialDisclosures);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = v => str(v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const addDays = (d, n) => { const [y, m, day] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, day) + n * 86400000).toISOString().slice(0, 10); };
  const longDate = d => { if (!ISO.test(str(d))) return ""; const t = new Date(`${d}T12:00:00Z`); return t.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }); };

  const DUE_DAYS = 30, OBJECT_DAYS = 14;
  const WITNESS = { will: "Will call", may: "May call if needed", impeach: "Only to impeach (not listed)", no: "Not calling" };
  const EXHIBIT = { will: "Expect to offer", may: "May offer if needed", impeach: "Only to impeach (not listed)" };
  const ROLES = ["Witness", "Expert", "Party"];

  const RULES = {
    US: { cite: "Fed. R. Civ. P. 26(a)(3)", due: `${DUE_DAYS} days before trial unless the court sets another date`, objections: `${OBJECT_DAYS} days after their disclosures are served (Fed. R. Civ. P. 26(a)(3)(B)); objections not made then are waived, except under Fed. R. Evid. 402 and 403, unless the court excuses it`, keepOut: "A witness or exhibit not disclosed when required may be kept out unless the failure was substantially justified or harmless (Fed. R. Civ. P. 37(c)(1))." },
    GA: { cite: "the pretrial order (Uniform Superior Court Rule 7.2)", due: "when the court's pretrial order or scheduling order says", objections: "when the court's pretrial order says", keepOut: "A witness or exhibit left off the pretrial order may be kept out at trial." }
  };
  const lawOf = l => (str(l).toUpperCase() === "GA" ? "GA" : "US");

  function state(caseData) {
    const s = caseData.pretrialDisclosures && typeof caseData.pretrialDisclosures === "object" && !Array.isArray(caseData.pretrialDisclosures) ? caseData.pretrialDisclosures : {};
    if (!s.witnesses || typeof s.witnesses !== "object") s.witnesses = {};
    if (!s.exhibits || typeof s.exhibits !== "object") s.exhibits = {};
    caseData.pretrialDisclosures = s;
    return s;
  }
  /** Read-only view that never adds pretrialDisclosures to the case */
  const read = caseData => {
    const s = (caseData && caseData.pretrialDisclosures) || {};
    return { ...s, witnesses: s.witnesses || {}, exhibits: s.exhibits || {} };
  };

  /** The trial date: set here, or from the witness plan */
  const trialOn = caseData => { const s = read(caseData); return ISO.test(str(s.trialOn)) ? s.trialOn : ISO.test(str(caseData.witnessPlan && caseData.witnessPlan.trialOn)) ? caseData.witnessPlan.trialOn : ""; };
  /** The date ours are due: the court's date if given, else 30 days before trial (federal), else "" */
  function dueOn(caseData, { law = "US" } = {}) {
    const s = read(caseData);
    if (ISO.test(str(s.dueOn))) return s.dueOn;
    const t = trialOn(caseData);
    return t && lawOf(law) === "US" ? addDays(t, -DUE_DAYS) : "";
  }
  /** Objections to theirs are due 14 days after they are served (federal) */
  function objectionsDue(caseData, { law = "US" } = {}) {
    const s = read(caseData);
    return ISO.test(str(s.theirsServedOn)) && lawOf(law) === "US" ? addDays(s.theirsServedOn, OBJECT_DAYS) : "";
  }

  /** Changes dates or one witness or exhibit's choice. Returns { state } or { error }. */
  function set(caseData, fields = {}) {
    if (!caseData || typeof caseData !== "object") return { error: "No case." };
    const s = state(caseData);
    for (const k of ["trialOn", "dueOn", "servedOn", "theirsServedOn", "objectionsServedOn"]) {
      if (!(k in fields)) continue;
      const v = str(fields[k]);
      if (v && !ISO.test(v)) return { error: `${k} must be a date (YYYY-MM-DD).` };
      s[k] = v;
    }
    if (fields.witnesses && typeof fields.witnesses === "object") {
      const known = new Set(people().kept(caseData).map(p => p.id));
      for (const [id, v] of Object.entries(fields.witnesses)) {
        if (!known.has(id)) return { error: `No person with id ${id}.` };
        if (!(v in WITNESS)) return { error: `A witness is one of ${Object.keys(WITNESS).join(", ")}.` };
        s.witnesses[id] = v;
      }
    }
    if (fields.exhibits && typeof fields.exhibits === "object") {
      const known = new Map(trialEx().list(caseData).map(t => [t.label.toLowerCase(), t.key]));
      trialEx().list(caseData).forEach(t => known.set(str(t.key).toLowerCase(), t.key));
      for (const [k, v] of Object.entries(fields.exhibits)) {
        const key = known.get(str(k).toLowerCase());
        if (!key) return { error: `${k} isn't a trial exhibit. Pick trial exhibits first.` };
        if (!(v in EXHIBIT)) return { error: `An exhibit is one of ${Object.keys(EXHIBIT).join(", ")}.` };
        s.exhibits[key] = v;
      }
    }
    return { state: s };
  }

  /** Witnesses: [{ id, name, role, contact, choice, listed }]; witnesses and experts default to "may", parties to "no" */
  function witnesses(caseData) {
    const s = read(caseData);
    return people().kept(caseData).filter(p => ROLES.includes(p.role)).map(p => {
      const choice = s.witnesses[p.id] in WITNESS ? s.witnesses[p.id] : p.role === "Party" ? "no" : "may";
      return { id: p.id, name: p.name, role: p.role, organization: str(p.organization), contact: str(p.contact), choice, listed: choice === "will" || choice === "may" };
    });
  }
  /** Exhibits: [{ key, label, name, index, choice, listed }]; default "will" */
  function exhibits(caseData) {
    const s = read(caseData);
    return trialEx().list(caseData).map(t => {
      const choice = s.exhibits[t.key] in EXHIBIT ? s.exhibits[t.key] : "will";
      return { key: t.key, label: t.label, name: str(t.ex.userDescription) || str(t.ex.name) || t.label, index: t.index, choice, listed: choice !== "impeach" };
    });
  }
  /** Our deposition designations, merged, by deposition: [{ exhibit, witness, ranges: ["12:3–14:7"] }] */
  function depositions(caseData) {
    const DD = designations();
    const byDepo = new Map();
    DD.list(caseData).filter(d => d.by === "ours").forEach(d => { if (!byDepo.has(d.exhibit)) byDepo.set(d.exhibit, []); });
    return [...byDepo.keys()].map(exhibit => {
      let merged = [];
      try { merged = DD.merged(caseData, exhibit, "ours"); } catch { merged = []; }
      const witness = str(merged[0] && merged[0].witness);
      const ranges = merged.length ? merged.map(r => `${r.from}–${r.to}`) : DD.list(caseData, { exhibit }).filter(d => d.by === "ours").map(d => `${d.from}–${d.to}`);
      return { exhibit, witness, ranges };
    });
  }

  /** Done/not-done steps */
  function checklist(caseData, { law = "US", today = todayIso() } = {}) {
    const s = read(caseData), w = witnesses(caseData), x = exhibits(caseData), due = dueOn(caseData, { law });
    const steps = [
      { text: "Trial date set", done: !!trialOn(caseData) },
      { text: "Each witness marked will call, may call, impeach only or not calling", done: w.length > 0 && w.every(p => p.role === "Party" || s.witnesses[p.id] in WITNESS) },
      { text: "Address and phone for each listed witness", done: w.filter(p => p.listed).every(p => p.contact) && w.some(p => p.listed) },
      { text: "Trial exhibits picked and marked expect or may offer", done: x.length > 0 },
      { text: "Deposition testimony you'll read designated by page and line (if any)", done: depositions(caseData).length > 0 },
      { text: `Disclosures served${due ? ` by ${longDate(due)}` : ""}`, done: !!s.servedOn }
    ];
    if (s.theirsServedOn) steps.push({ text: `Objections to theirs served${objectionsDue(caseData, { law }) ? ` by ${longDate(objectionsDue(caseData, { law }))}` : ""}`, done: !!s.objectionsServedOn });
    return steps;
  }

  /** Plain warnings */
  function warnings(caseData, { law = "US", today = todayIso() } = {}) {
    const R = RULES[lawOf(law)], s = read(caseData), out = [];
    const w = witnesses(caseData).filter(p => p.listed), x = exhibits(caseData).filter(e => e.listed);
    const due = dueOn(caseData, { law });
    if (due && !s.servedOn && due < today) out.push(`Your disclosures were due ${longDate(due)}. ${R.keepOut} Serve them now and consider asking the court for leave.`);
    else if (due && !s.servedOn) out.push(`Due ${longDate(due)} (${R.due}).`);
    const missing = w.filter(p => !p.contact).map(p => p.name);
    if (missing.length && lawOf(law) === "US") out.push(`No address or phone for ${missing.join(", ")}. Rule 26(a)(3)(A)(i) asks for each listed witness's address and phone unless it was already given.`);
    const news = (() => { try { return disclosures().whatsNew(caseData); } catch { return null; } })();
    if (news) {
      const newPeople = new Set(news.people);
      const late = w.filter(p => newPeople.has(p.name)).map(p => p.name);
      if (late.length) out.push(`${late.join(", ")} ${late.length === 1 ? "wasn't" : "weren't"} in your initial disclosures. ${R.keepOut} Supplement now if you haven't.`);
      const newDocs = new Set(news.documents.map(d => (d.match(/^Exhibit (\d+)/) || [])[1]).filter(Boolean));
      const lateEx = x.filter(e => newDocs.has(String(e.index + 1))).map(e => e.label);
      if (lateEx.length) out.push(`${lateEx.join(", ")} ${lateEx.length === 1 ? "wasn't" : "weren't"} in your initial disclosures or production. Make sure each was produced in discovery.`);
    }
    const objDue = objectionsDue(caseData, { law });
    if (objDue && !s.objectionsServedOn) out.push(`Objections to their disclosures are due ${longDate(objDue)}: ${R.objections}.`);
    if (lawOf(law) === "GA") out.push("Georgia has no separate pretrial disclosure rule: these lists go in the pretrial order. Check your court's order for the date and form.");
    return out;
  }

  const row = cells => `<tr>${cells.map(c => `<td style="border: 1px solid #000; padding: 4px 6px; vertical-align: top;">${c}</td>`).join("")}</tr>`;
  const head = cells => `<tr>${cells.map(c => `<th style="border: 1px solid #000; padding: 4px 6px; text-align: left;">${c}</th>`).join("")}</tr>`;
  const table = (h, rows) => `<table style="width: 100%; border-collapse: collapse; font-size: 11pt; line-height: 1.3; margin: 6px 0 14px;">${head(h)}${rows.join("")}</table>`;

  /** The body of the disclosures (the caller adds caption and signature) */
  function disclosuresHtml(caseData, { law = "US", party = "Plaintiff" } = {}) {
    const R = RULES[lawOf(law)];
    const w = witnesses(caseData), x = exhibits(caseData), d = depositions(caseData);
    const section = (title, list) => (list.length ? table(["Name", "Address and phone", "Role"], list.map(p => row([`<strong>${esc(p.name)}</strong>${p.organization ? `<br>${esc(p.organization)}` : ""}`, esc(p.contact) || "[address and phone]", esc(p.role)]))) : `<p>None.</p>`);
    const exSection = list => (list.length ? table(["No.", "Description"], list.map(e => row([esc(e.label), esc(e.name)]))) : `<p>None.</p>`);
    return `
      <p>${esc(party)} makes the following pretrial disclosures under ${esc(R.cite)}. ${esc(party)} reserves the right to call any witness and offer any exhibit listed by any other party, and to use any witness or exhibit solely for impeachment.</p>
      <p style="font-weight: bold;">A. Witnesses ${esc(party)} expects to present</p>${section("will", w.filter(p => p.choice === "will"))}
      <p style="font-weight: bold;">B. Witnesses ${esc(party)} may call if the need arises</p>${section("may", w.filter(p => p.choice === "may"))}
      <p style="font-weight: bold;">C. Testimony to be presented by deposition</p>${d.length ? table(["Deposition", "Pages and lines"], d.map(x2 => row([esc(x2.witness ? `Deposition of ${x2.witness}` : x2.exhibit), esc(x2.ranges.join("; "))]))) : "<p>None.</p>"}
      <p style="font-weight: bold;">D. Exhibits ${esc(party)} expects to offer</p>${exSection(x.filter(e => e.choice === "will"))}
      <p style="font-weight: bold;">E. Exhibits ${esc(party)} may offer if the need arises</p>${exSection(x.filter(e => e.choice === "may"))}`;
  }

  /** Entries for the deadline list */
  function deadlineEntries(caseData, { today = todayIso(), law = "US" } = {}) {
    const s = read(caseData), out = [], due = dueOn(caseData, { law });
    if (due && !s.servedOn && due >= addDays(today, -30)) out.push({ id: "pretrial-disclosures", type: "filing", kind: "pretrial-disclosures", title: "Serve pretrial disclosures (witnesses, deposition testimony, exhibits)", due,
      rule: lawOf(law) === "US" ? `${DUE_DAYS} days before trial unless the court sets another date (Fed. R. Civ. P. 26(a)(3)(B))` : "The date in the court's order", steps: ["List will-call and may-call witnesses with address and phone.", "List the deposition testimony you'll read by page and line.", "List exhibits you expect to offer and may offer.", "Serve every party and keep proof."], servedOn: "", method: "", count: 1, done: false });
    const obj = objectionsDue(caseData, { law });
    if (obj && !s.objectionsServedOn) out.push({ id: "pretrial-disclosure-objections", type: "filing", kind: "pretrial-objections", title: "Object to their pretrial disclosures", due: obj,
      rule: `${OBJECT_DAYS} days after theirs were served (Fed. R. Civ. P. 26(a)(3)(B))`, steps: ["Object to deposition testimony they designated and to the admissibility of their exhibits.", "Objections not made now may be waived."], servedOn: s.theirsServedOn, method: "", count: 1, done: false });
    return out;
  }

  return { DUE_DAYS, OBJECT_DAYS, WITNESS, EXHIBIT, RULES, state, read, trialOn, dueOn, objectionsDue, set, witnesses, exhibits, depositions, checklist, warnings, disclosuresHtml, deadlineEntries };
});
