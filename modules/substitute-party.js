// A party died or can't act (issue #682). Death: the case goes on only if the right person is substituted; in federal
// court a motion must be made within 90 days after a statement noting the death is served, or the claims by or against
// the person who died are dismissed (Fed. R. Civ. P. 25(a)(1)). Georgia: O.C.G.A. § 9-11-25(a) (substitution; the
// court may dismiss if no motion within a reasonable time) and § 9-2-41 (a case doesn't end on a party's death if the
// claim survives). Incapacity: Rule 25(b). A minor or an incompetent person sues or is sued through a general
// guardian, conservator, or a next friend or guardian ad litem (Fed. R. Civ. P. 17(c); O.C.G.A. § 9-11-17(c)).
// Pure logic shared with the tests.
//
//   caseData.substitution = { events: [{ id, kind: "death"|"incapacity"|"minor", party, side, date, suggestionServedOn,
//                             representative, capacity, appointedBy, movedOn }] }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SubstituteParty = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const long = d => { if (!ISO.test(str(d))) return str(d); const [y, m, day] = d.split("-").map(Number); return `${MONTHS[m - 1]} ${day}, ${y}`; };

  const RULES = {
    US: { death: "Fed. R. Civ. P. 25(a)(1)", incapacity: "Fed. R. Civ. P. 25(b)", minor: "Fed. R. Civ. P. 17(c)", days: 90 },
    GA: { death: "O.C.G.A. § 9-11-25(a)", incapacity: "O.C.G.A. § 9-11-25(b)", minor: "O.C.G.A. § 9-11-17(c)", survival: "O.C.G.A. § 9-2-41", days: 0 }
  };
  const law = l => RULES[str(l).toUpperCase()] || { death: "your state's rule on substituting parties", incapacity: "your state's rule on substituting parties", minor: "your state's rule on suits by minors and incompetent persons", days: 0 };
  const KINDS = { death: "A party died", incapacity: "A party became unable to act (incapacity)", minor: "A party is a minor or can't act for themselves" };
  const CAPACITIES = ["executor", "administrator", "personal representative", "heir", "guardian", "conservator", "next friend", "guardian ad litem"];

  function state(caseData) {
    const s = caseData.substitution && typeof caseData.substitution === "object" ? caseData.substitution : (caseData.substitution = {});
    if (!Array.isArray(s.events)) s.events = [];
    return s;
  }
  function clean(e, prev = {}) {
    const x = { ...prev };
    if ("kind" in e) x.kind = KINDS[e.kind] ? e.kind : "death";
    for (const k of ["party", "representative", "appointedBy"]) if (k in e) x[k] = str(e[k]).trim().slice(0, 300);
    if ("side" in e) x.side = /defendant/i.test(str(e.side)) ? "defendant" : "plaintiff";
    if ("capacity" in e) x.capacity = CAPACITIES.includes(str(e.capacity).toLowerCase()) ? str(e.capacity).toLowerCase() : "";
    for (const k of ["date", "suggestionServedOn", "movedOn"]) if (k in e) x[k] = iso(e[k]);
    return x;
  }
  function add(caseData, e = {}) {
    const s = state(caseData);
    const x = clean({ kind: "death", side: "plaintiff", party: "", representative: "", capacity: "", appointedBy: "", date: "", suggestionServedOn: "", movedOn: "", ...e });
    if (!x.party) return { error: "Name the party." };
    x.id = `sub-${Date.now().toString(36)}-${s.events.length}`;
    s.events.push(x);
    return { event: x };
  }
  function edit(caseData, id, e = {}) {
    const s = state(caseData), i = s.events.findIndex(x => x.id === id);
    if (i < 0) return { error: "Not found." };
    s.events[i] = clean(e, s.events[i]);
    return { event: s.events[i] };
  }
  /** The last day to move to substitute (federal: 90 days after the statement of death is served) */
  function dueOn(ev, { law: l = "US" } = {}) {
    const d = law(l).days;
    return ev.kind === "death" && d && ev.suggestionServedOn ? addDays(ev.suggestionServedOn, d) : "";
  }

  function warnings(caseData, { law: l = "US", today = todayIso() } = {}) {
    const out = [], rule = law(l);
    for (const ev of state(caseData).events) {
      const who = ev.party || "the party";
      if (ev.kind === "death") {
        if (!ev.suggestionServedOn) out.push(`No statement noting ${who}'s death has been served. The ${rule.days ? `${rule.days}-day` : ""} clock to substitute starts when one is served on the parties${rule.days ? " and on the nonparty successor or representative" : ""}.`.replace("The  clock", "The clock"));
        if (!ev.representative) out.push(`Name who will take ${who}'s place: the executor or administrator of the estate, or an heir if no estate is opened. Probate court usually appoints them.`);
        const due = dueOn(ev, { law: l });
        if (due && !ev.movedOn) out.push(today > due ? `The ${rule.days} days to move to substitute for ${who} ended on ${long(due)}. Without a motion, the claims by or against ${who} must be dismissed; ask about an extension for excusable neglect (Rule 6(b)).` : `Move to substitute for ${who} by ${long(due)}.`);
        if (!rule.days && !ev.movedOn) out.push(`Move to substitute for ${who} promptly; the court may dismiss after an unreasonable delay${rule.survival ? `. The claim survives under ${rule.survival} if it isn't one that ends with the person` : ""}.`);
      } else if (ev.kind === "minor") {
        if (!ev.representative) out.push(`A minor or a person who can't act for themselves needs a guardian, conservator or next friend to sue or defend (${rule.minor}). Name who it will be.`);
        else if (ev.capacity === "next friend" || ev.capacity === "guardian ad litem") out.push(`Ask the court to appoint ${ev.representative} as ${ev.capacity} for ${who}.`);
      } else if (ev.kind === "incapacity" && !ev.movedOn) out.push(`Move to substitute ${ev.representative || "the guardian or conservator"} for ${who} (${rule.incapacity}).`);
    }
    return out;
  }

  function suggestionHtml(ev, { law: l = "US", role = "Plaintiff" } = {}) {
    const p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    return [
      p(`${esc(role)} notes on the record, under ${esc(law(l).death)}, the death of ${esc(ev.party) || "[party]"}, ${ev.side === "defendant" ? "a defendant" : "a plaintiff"} in this action, on or about ${esc(long(ev.date)) || "[date of death]"}.`),
      ev.representative ? p(`On information and belief, ${esc(ev.representative)} is the ${esc(ev.capacity || "representative")} of ${esc(ev.party)}${ev.appointedBy ? `, appointed by ${esc(ev.appointedBy)}` : ""}.`) : "",
      p("This statement is being served on all parties and on the decedent's successor or representative.")
    ].join("");
  }

  function motionHtml(ev, { law: l = "US", role = "Plaintiff" } = {}) {
    const rule = law(l), p = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
    const rep = esc(ev.representative) || "[representative]", who = esc(ev.party) || "[party]";
    if (ev.kind === "minor") {
      return [
        p(`${esc(role)} moves under ${esc(rule.minor)} for the appointment of ${rep} as ${esc(ev.capacity || "next friend")} of ${who}, who ${ev.date ? `was born on ${esc(long(ev.date))} and ` : ""}cannot act for themselves in this action.`),
        p(`${rep} has no interest adverse to ${who} and is willing to serve.`),
        p(`${esc(role)} asks the Court to appoint ${rep} and to direct that the case proceed with ${rep} acting for ${who}.`)
      ].join("");
    }
    const why = ev.kind === "death" ? `${who} died on or about ${esc(long(ev.date)) || "[date]"}${ev.suggestionServedOn ? `; a statement noting the death was served on ${esc(long(ev.suggestionServedOn))}` : ""}` : `${who} has become unable to act in this case`;
    return [
      p(`${esc(role)} moves under ${esc(ev.kind === "death" ? rule.death : rule.incapacity)} to substitute ${rep}, ${esc(ev.capacity || "the proper representative")} of ${who}, as a ${ev.side === "defendant" ? "defendant" : "plaintiff"} in this action.`),
      p(`${why}. ${ev.kind === "death" ? "The claims in this action were not extinguished by the death." : ""}`),
      ev.appointedBy ? p(`${rep} was appointed by ${esc(ev.appointedBy)}; a copy of the letters of appointment is attached.`) : "",
      p(`${ev.kind === "death" && dueOn(ev, { law: l }) ? `This motion is made within ${rule.days} days after service of the statement noting the death. ` : ""}It is being served on the parties and on ${rep}.`),
      p(`${esc(role)} asks the Court to substitute ${rep} for ${who} and to amend the caption accordingly.`)
    ].join("");
  }

  function deadlineEntries(caseData, { law: l = "US", today = todayIso() } = {}) {
    const s = caseData.substitution;
    if (!s || typeof s !== "object" || !Array.isArray(s.events)) return [];
    return s.events.filter(ev => !ev.movedOn).map(ev => ({ ev, due: dueOn(ev, { law: l }) })).filter(x => x.due && x.due >= addDays(today, -30)).map(({ ev, due }) => ({
      id: `substitution-${ev.id}`, type: "motion", kind: "substitution", title: `Motion to substitute for ${ev.party} due`, due,
      rule: `${law(l).death}: 90 days after the statement noting the death is served`, steps: ["File and serve the motion to substitute, on the parties and the representative."],
      servedOn: ev.suggestionServedOn, method: "", count: 1, done: false
    }));
  }

  return { RULES, KINDS, CAPACITIES, state, add, edit, dueOn, warnings, suggestionHtml, motionHtml, deadlineEntries };
});
