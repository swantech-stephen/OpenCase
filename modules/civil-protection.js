// Civil protective order for stalking or family violence (#715). A person who is being stalked, threatened or abused
// can ask a court for a protective order, often the same day (ex parte) with a full hearing soon after. Builds the
// petition from incidents in the incident journal, tracks the ex parte order, the hearing, service on the respondent
// and when the order ends, and shows safety resources plainly. Georgia: family violence O.C.G.A. § 19-13-1 et seq.,
// stalking § 16-5-94, dating violence § 19-13A-1 et seq. Pure logic shared with the tests; the window is
// open-civil-protection.js. (Not the discovery protective order: that's protective-order.js.)
//   caseData.civilProtection = { kind, relationship, respondent, incidents: [journal id], relief: [key], filedOn,
//                                exParte, exParteOn, hearingOn, servedOn, outcome, expiresOn }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CivilProtection = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const days = (a, b) => Math.round((Date.parse(b + "T12:00:00Z") - Date.parse(a + "T12:00:00Z")) / 86400000);
  const isGA = law => str(law).toUpperCase() === "GA";

  const KINDS = { family: "Family violence (a family or household member)", dating: "Dating violence (someone I dated)", stalking: "Stalking (anyone, including a stranger)" };
  const RELATIONSHIPS = {
    spouse: "Spouse or former spouse", coparent: "We have a child together", parent: "Parent, child, stepparent or stepchild", household: "We live or lived in the same household",
    dating: "Dating partner or former dating partner", other: "Someone else (neighbor, coworker, acquaintance, stranger)"
  };
  const FAMILY_REL = ["spouse", "coparent", "parent", "household"];
  const RELIEF = {
    stayAway: { label: "Stay away from me, my home, work and school", all: true },
    noContact: { label: "No contact of any kind (calls, texts, social media, through others)", all: true },
    others: { label: "Protect my children or household members too", all: true },
    firearms: { label: "Give up firearms while the order lasts", all: true },
    residence: { label: "Let me stay in the home we share; respondent moves out", family: true },
    custody: { label: "Temporary custody of our children and visitation terms", family: true },
    support: { label: "Temporary child or spousal support", family: true },
    property: { label: "Possession of a car, pets or personal belongings", family: true },
    counseling: { label: "Respondent attends a family violence intervention program", family: true },
    fees: { label: "Respondent pays my court costs and attorney's fees", all: true }
  };
  const PHRASE = { stayAway: "stay at least [distance] away from Petitioner and Petitioner's home, workplace and school", noContact: "have no contact with Petitioner, directly or through others, including by telephone, text message, email or social media",
    others: "stay away from and have no contact with Petitioner's children and household members", firearms: "surrender any firearms and not possess firearms while the order is in effect",
    residence: "vacate the shared residence and grant Petitioner its exclusive use", custody: "award Petitioner temporary custody of the parties' minor children and set visitation terms that keep Petitioner and the children safe",
    support: "pay temporary child and/or spousal support", property: "allow Petitioner possession of [vehicle, pets, personal belongings]", counseling: "complete a family violence intervention program", fees: "pay Petitioner's court costs and attorney's fees" };
  const EXPARTE = { "": "Not asked or not decided", granted: "Granted (temporary order in place)", denied: "Denied (hearing still set)" };
  const OUTCOMES = { "": "Not decided yet", granted: "Order granted after hearing", consent: "Consent order (agreed)", denied: "Denied", dismissed: "Dismissed" };

  /**
   * The notes an incident can be picked from: Testify notes that aren't archived, in the shape the petition reads
   * ({ id, at, text, where, who, exhibits }). The incident journal is part of Testify; a case not opened since still
   * has its old list, read the same way.
   */
  function notes(caseData) {
    const c = caseData || {};
    const day = n => str(n.at) || (() => { const d = new Date(n.createdAt); return isNaN(d) ? "" : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); })();
    const fromTestify = (Array.isArray(c.testify) ? c.testify : []).filter(n => n && !n.archived && str(n.text).trim())
      .map(n => ({ id: n.id, at: day(n), text: n.text, where: str(n.where), who: Array.isArray(n.who) ? n.who : [], exhibits: Array.isArray(n.files) ? n.files : [], history: n.history || [] }));
    return [...fromTestify, ...(Array.isArray(c.journal) ? c.journal : []).filter(e => e && e.id)];
  }

  /** Read-only: never adds caseData.civilProtection just by looking. */
  function state(caseData) {
    const v = caseData && caseData.civilProtection && typeof caseData.civilProtection === "object" ? caseData.civilProtection : {};
    const ids = new Set(notes(caseData).map(e => e.id));
    return { kind: KINDS[v.kind] ? v.kind : "family", relationship: RELATIONSHIPS[v.relationship] ? v.relationship : "", respondent: str(v.respondent),
      incidents: (Array.isArray(v.incidents) ? v.incidents : []).filter(id => ids.has(id)), relief: (Array.isArray(v.relief) ? v.relief : []).filter(k => RELIEF[k]),
      filedOn: iso(v.filedOn), exParte: EXPARTE[v.exParte] != null ? v.exParte || "" : "", exParteOn: iso(v.exParteOn), hearingOn: iso(v.hearingOn),
      servedOn: iso(v.servedOn), outcome: OUTCOMES[v.outcome] != null ? v.outcome || "" : "", expiresOn: iso(v.expiresOn) };
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    if (KINDS[f.kind]) v.kind = f.kind;
    if ("relationship" in f && (RELATIONSHIPS[f.relationship] || f.relationship === "")) v.relationship = f.relationship;
    if ("respondent" in f) v.respondent = str(f.respondent).slice(0, 200);
    if (Array.isArray(f.incidents)) { const ids = new Set(notes(caseData).map(e => e.id)); v.incidents = [...new Set(f.incidents.filter(id => ids.has(id)))]; }
    if (Array.isArray(f.relief)) v.relief = [...new Set(f.relief.filter(k => RELIEF[k]))];
    for (const k of ["filedOn", "exParteOn", "hearingOn", "servedOn", "expiresOn"]) if (k in f) v[k] = iso(f[k]);
    if ("exParte" in f && EXPARTE[f.exParte] != null) v.exParte = f.exParte;
    if ("outcome" in f && OUTCOMES[f.outcome] != null) v.outcome = f.outcome;
    caseData.civilProtection = v;
    return v;
  }
  const toggle = (caseData, field, key, on) => { const v = state(caseData); return set(caseData, { [field]: on ? [...v[field], key] : v[field].filter(k => k !== key) }); };

  /** Relief that fits the kind of order (custody, residence and support come only with a family violence order). */
  const reliefFor = kind => Object.keys(RELIEF).filter(k => RELIEF[k].all || kind === "family");

  /** The incidents picked, oldest first, from the Testify notes. */
  function incidents(caseData) {
    const v = state(caseData), byId = new Map(notes(caseData).map(e => [e.id, e]));
    return v.incidents.map(id => byId.get(id)).filter(Boolean).sort((a, b) => str(a.at).localeCompare(str(b.at)));
  }

  /** The date the full hearing must happen by (Georgia: within 30 days of filing), or "". */
  function hearingBy(caseData, { law = "US" } = {}) {
    const v = state(caseData);
    return isGA(law) && v.filedOn ? addDays(v.filedOn, 30) : "";
  }

  function resources({ law = "US" } = {}) {
    const out = [{ label: "In danger right now", contact: "Call 911" },
      { label: "National Domestic Violence Hotline (24/7, free, confidential)", contact: "1-800-799-7233, or text START to 88788" }];
    if (isGA(law)) out.push({ label: "Georgia statewide domestic violence hotline", contact: "1-800-33-HAVEN (1-800-334-2836)" });
    out.push({ label: "988 Suicide & Crisis Lifeline", contact: "Call or text 988" });
    return out;
  }

  function warnings(caseData, { law = "US", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const v = state(caseData), out = [], ga = isGA(law);
    out.push("If you are in danger right now, call 911. A protective order is a court paper; it doesn't replace a safety plan.");
    if (!v.respondent) out.push("Name the person you need protection from, with any address where they can be served.");
    if (v.kind === "family" && v.relationship && !FAMILY_REL.includes(v.relationship))
      out.push(v.relationship === "dating" ? "A dating partner usually isn't a family or household member. Choose dating violence instead." : "Family violence orders need a family or household relationship. For anyone else, a stalking order may fit.");
    if (v.kind === "dating" && v.relationship && v.relationship !== "dating") out.push("Dating violence orders need a dating relationship. Pick the kind of order that matches how you know the person.");
    const off = v.relief.filter(k => !reliefFor(v.kind).includes(k));
    if (off.length) out.push(`${off.map(k => RELIEF[k].label).join("; ")}: usually only available with a family violence order. In a stalking or dating case, ask about it in family court.`);
    if (!v.incidents.length) out.push("Pick the incidents from your incident journal that show what happened: the most recent and the most serious first. Dates, exact words of threats, injuries, witnesses and photos matter.");
    else {
      const list = incidents(caseData);
      if (list.length && v.kind === "stalking" && list.length < 2) out.push("Stalking usually means a pattern (more than one incident) of following, contacting or watching that causes fear. Add every incident you have.");
      const last = list[list.length - 1];
      if (last && last.at && days(str(last.at).slice(0, 10), today) > 90) out.push("Your most recent incident is more than 90 days old. Courts look for a present danger, so include anything recent, even small contacts.");
      if (list.some(e => !(e.exhibits || []).length) && list.length) out.push("Attach what you have to each incident in the journal: photos of injuries or damage, screenshots of messages, call logs, police report numbers.");
    }
    if (v.filedOn && !v.hearingOn) out.push(ga ? `Georgia requires the full hearing within 30 days of filing (by ${hearingBy(caseData, { law })}); if it isn't held, the temporary order ends. Ask the clerk for the date.` : "Ask the clerk for the full hearing date; it's usually set within a few weeks of filing.");
    if (v.hearingOn && !v.servedOn && v.hearingOn >= today) out.push("The respondent must be served with the petition and any ex parte order before the hearing. The sheriff usually serves these at no cost; call to check it's done.");
    if (v.hearingOn && v.hearingOn >= today) out.push("At the hearing, bring copies of the petition, your journal pages, photos, messages and any police reports, and ask any witnesses to come. You will tell the judge what happened in your own words.");
    if (v.outcome === "granted" || v.outcome === "consent") {
      if (!v.expiresOn) out.push(ga ? "Write down when the order ends. In Georgia a protective order lasts up to one year and can be extended, or made permanent, if you ask before it ends." : "Write down when the order ends and ask the clerk how to extend it before then.");
      else if (days(today, v.expiresOn) <= 30 && days(today, v.expiresOn) >= 0) out.push(`The order ends on ${v.expiresOn}. To extend it, file a motion before then.`);
      out.push("Keep a copy of the order with you. If the respondent breaks it, call the police and write it in your incident journal.");
    }
    if (ga) out.push("Georgia: family violence O.C.G.A. § 19-13-1 et seq.; stalking § 16-5-94; dating violence § 19-13A-1 et seq. Courts have their own forms; the clerk or a domestic violence advocate can help you fill them in for free.");
    else out.push("Protective orders are set by state law and the forms vary by court. The clerk or a domestic violence advocate can help you fill them in for free.");
    out.push("This is information, not legal advice.");
    return out;
  }

  const P = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
  function petitionHtml(caseData, { law = "US", labelOf = id => id, petitioner = "Petitioner" } = {}) {
    const v = state(caseData), ga = isGA(law), list = incidents(caseData);
    const basis = v.kind === "stalking" ? (ga ? "O.C.G.A. § 16-5-94" : "the stalking protective order law of this State") : v.kind === "dating" ? (ga ? "O.C.G.A. § 19-13A-1 et seq." : "the dating violence protective order law of this State") : (ga ? "O.C.G.A. § 19-13-1 et seq." : "the family violence law of this State");
    const out = [P(`${esc(petitioner)} petitions this Court for a protective order against ${esc(v.respondent) || "[Respondent]"} under ${basis}, and asks for a temporary ex parte order until a hearing can be held.`)];
    out.push(P(`1. Relationship: ${v.relationship ? esc(RELATIONSHIPS[v.relationship]) : "[how Petitioner knows Respondent]"}.`));
    out.push(P(`2. Respondent has committed the following acts${v.kind === "stalking" ? ", which form a pattern of conduct that places Petitioner in reasonable fear for Petitioner's safety" : ""}:`));
    if (list.length) list.forEach((e, i) => {
      const when = str(e.at).replace("T", " at "), who = (e.who || []).length ? ` Present: ${e.who.map(esc).join(", ")}.` : "", ex = (e.exhibits || []).length ? ` (See ${e.exhibits.map(id => esc(labelOf(id))).join(", ")}.)` : "";
      out.push(P(`(${String.fromCharCode(97 + (i % 26))}) On ${esc(when) || "[date]"}${e.where ? `, at ${esc(e.where)}` : ""}: ${esc(e.text)}${who}${ex}`));
    });
    else out.push(P("(a) [Date, place, and exactly what Respondent did or said.]"));
    out.push(P(`3. Petitioner is in fear for Petitioner's safety${v.relief.includes("others") ? " and the safety of Petitioner's children and household members" : ""}, and an order is needed to prevent further harm.`));
    const relief = v.relief.length ? v.relief : ["stayAway", "noContact"];
    out.push(P(`WHEREFORE, Petitioner asks the Court to order Respondent to: ${relief.map((k, i) => `(${i + 1}) ${PHRASE[k]}`).join("; ")}; and to grant such other relief as the Court finds necessary for Petitioner's protection.`));
    out.push(P("VERIFICATION. I swear or affirm that the facts in this petition are true to the best of my knowledge."));
    return out.join("");
  }

  function deadlineEntries(caseData, { law = "US" } = {}) {
    const raw = caseData && caseData.civilProtection;
    if (!raw || typeof raw !== "object") return [];
    const v = state(caseData), out = [], done = !!v.outcome;
    if (v.hearingOn) out.push({ id: "cpo-hearing", type: "court", kind: "hearing", title: `Protective order hearing${v.respondent ? ` (${v.respondent})` : ""}`, due: v.hearingOn, rule: isGA(law) ? "O.C.G.A. § 19-13-3(c)" : "",
      steps: ["Check the respondent was served.", "Bring the petition, journal pages, photos, messages and police reports.", "Ask witnesses to come."], servedOn: v.servedOn, method: "", count: 1, done });
    else { const by = hearingBy(caseData, { law }); if (by) out.push({ id: "cpo-hearing", type: "court", kind: "hearing", title: "Protective order hearing must be held by", due: by, rule: "O.C.G.A. § 19-13-3(c)",
      steps: ["Ask the clerk for the hearing date."], servedOn: "", method: "", count: 1, done }); }
    if (v.expiresOn && (v.outcome === "granted" || v.outcome === "consent")) out.push({ id: "cpo-extend", type: "court", kind: "motion", title: "Protective order ends: ask to extend before this date", due: addDays(v.expiresOn, -14), rule: "",
      steps: ["Decide whether you still need protection.", "File a motion to extend the order before it ends."], servedOn: "", method: "", count: 1, done: false });
    return out;
  }

  return { KINDS, RELATIONSHIPS, RELIEF, EXPARTE, OUTCOMES, state, set, toggle, reliefFor, incidents, hearingBy, resources, warnings, petitionHtml, deadlineEntries, notes };
});
