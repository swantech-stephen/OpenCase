// Inspect a place or thing (#766). Besides papers and files, a party may ask another party to let them enter land
// it controls, or to inspect, measure, survey, photograph, test or sample a thing it has (Fed. R. Civ. P.
// 34(a)(1)(B), (a)(2); O.C.G.A. § 9-11-34(a)). The request names a reasonable time, place and manner, and the other
// side answers within 30 days. A non-party is reached by subpoena instead (Rule 34(c), Rule 45). Kept as:
//
//   caseData.inspections = [{ id: "I1", what, kind: "land"|"thing", controlledBy, nonParty, address, actions[],
//                             destructive, date, time, hours, attendees, servedOn, response, counterDate,
//                             doneOn, notes, exhibits[] }]
//
// Pure logic with no DOM code, shared by the browser (window.EntryInspection) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.EntryInspection = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const toUtc = d => { const [y, m, day] = d.split("-").map(Number); return Date.UTC(y, m - 1, day); };
  const addDays = (d, n) => new Date(toUtc(d) + n * 86400000).toISOString().slice(0, 10);
  const todayIso = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const truthy = v => v === true || v === "true" || v === "on";

  const RULES = {
    US: { cite: "Fed. R. Civ. P. 34(a)(1)(B) and (a)(2)", respond: "Fed. R. Civ. P. 34(b)(2)(A)", compel: "Fed. R. Civ. P. 37(a)(3)(B)(iv)", nonParty: "Fed. R. Civ. P. 34(c) and 45" },
    GA: { cite: "O.C.G.A. § 9-11-34(a)", respond: "O.C.G.A. § 9-11-34(b)(2)", compel: "O.C.G.A. § 9-11-37(a)", nonParty: "O.C.G.A. § 9-11-34(c)" }
  };
  const law = l => RULES[str(l).toUpperCase()] || RULES.US;
  const KINDS = { land: "A place", thing: "A thing" };
  const ACTIONS = { inspect: "Inspect", measure: "Measure", survey: "Survey", photograph: "Photograph and video", test: "Test", sample: "Take samples" };
  const RESPONSES = { "": "No answer yet", agreed: "Agreed", objected: "Objected", counter: "Offered another date", partial: "Agreed in part" };
  const DAYS = 30;
  const THING = /\b(truck|car|vehicle|van|bus|trailer|motorcycle|bike|bicycle|boat|machine|machinery|equipment|device|phone|laptop|computer|tablet|hard drive|server|camera|tool|ladder|product|part|tire|brakes?|engine|appliance|heater|pump|forklift|crane|item|object|sample|records? box)\b/i;
  const LAND = /\b(land|property|lot|parcel|house|home|apartment|unit|building|premises|store|warehouse|office|yard|field|site|room|basement|roof|parking|road|intersection|farm|facility|plant)\b/i;
  /** A place or a thing, from the words used, when the kind isn't given */
  const guessKind = what => (THING.test(what) && !LAND.test(what) ? "thing" : "land");

  const list = caseData => (Array.isArray(caseData.inspections) ? caseData.inspections : (caseData.inspections = []));
  const find = (caseData, id) => list(caseData).find(i => str(i.id).toLowerCase() === str(id).toLowerCase()) || null;

  function clean(f) {
    const actions = (Array.isArray(f.actions) ? f.actions : str(f.actions).split(/[,;]\s*/)).map(str).filter(a => ACTIONS[a]);
    return {
      what: str(f.what).slice(0, 300), kind: KINDS[f.kind] ? f.kind : "land", controlledBy: str(f.controlledBy).slice(0, 200),
      nonParty: truthy(f.nonParty), address: str(f.address).slice(0, 300), actions: [...new Set(actions)],
      destructive: truthy(f.destructive), date: iso(f.date), time: str(f.time).slice(0, 40),
      hours: Number(f.hours) > 0 ? Math.round(Number(f.hours) * 2) / 2 : 0, attendees: str(f.attendees).slice(0, 500),
      servedOn: iso(f.servedOn), response: RESPONSES[f.response] !== undefined ? str(f.response) : "", counterDate: iso(f.counterDate),
      doneOn: iso(f.doneOn), notes: str(f.notes).slice(0, 5000),
      exhibits: (Array.isArray(f.exhibits) ? f.exhibits : []).map(str).filter(Boolean).slice(0, 200)
    };
  }
  const badDate = f => ["date", "servedOn", "counterDate", "doneOn"].find(k => str(f[k]) && !ISO.test(str(f[k])));

  function add(caseData, fields = {}) {
    const bad = badDate(fields);
    if (bad) return { error: "Dates are YYYY-MM-DD." };
    const c = clean(fields);
    if (!c.what) return { error: "Name the place or thing to inspect." };
    const n = list(caseData).reduce((m, i) => Math.max(m, Number(str(i.id).replace(/\D/g, "")) || 0), 0) + 1;
    const i = { id: `I${n}`, ...c, kind: KINDS[fields.kind] ? fields.kind : guessKind(c.what), actions: c.actions.length ? c.actions : ["inspect", "photograph"] };
    list(caseData).push(i);
    return { inspection: i };
  }
  function edit(caseData, id, fields = {}) {
    const i = find(caseData, id);
    if (!i) return { error: `No inspection ${id}.` };
    if (badDate(fields)) return { error: "Dates are YYYY-MM-DD." };
    const c = clean({ ...i, ...fields });
    if (!c.what) return { error: "Name the place or thing to inspect." };
    Object.assign(i, c);
    return { inspection: i };
  }
  function remove(caseData, id) {
    const all = list(caseData), at = all.findIndex(i => i.id === id);
    if (at < 0) return { error: `No inspection ${id}.` };
    return { removed: all.splice(at, 1)[0] };
  }

  /** When their written answer is due: 30 days after service (the court may shorten or the parties extend it) */
  const answerDue = i => (i.servedOn ? addDays(i.servedOn, DAYS) : "");

  /** draft · served · overdue · agreed · objected · counter · partial · done */
  function status(i, today = todayIso()) {
    if (i.doneOn) return "done";
    if (i.response) return i.response;
    if (!i.servedOn) return "draft";
    return answerDue(i) < today ? "overdue" : "served";
  }
  const STATUS_LABELS = { draft: "Not served yet", served: "Waiting for their answer", overdue: "Their answer is late", agreed: "Agreed", objected: "Objected", counter: "They offered another date", partial: "Agreed in part", done: "Done" };

  function warnings(caseData, i, { law: l = "US", today = todayIso() } = {}) {
    const r = law(l), out = [];
    if (i.nonParty) out.push(`${i.controlledBy || "The owner"} isn't a party, so a request won't reach them; use a subpoena to permit inspection (${r.nonParty}). See Subpoenas.`);
    if (!i.controlledBy) out.push("Say who has the place or thing; the request goes to that party.");
    if (!i.date) out.push("Propose a reasonable date and time; the rule asks for a reasonable time, place and manner.");
    if (!i.hours) out.push("Say about how long it will take.");
    if (i.destructive || i.actions.includes("test") || i.actions.includes("sample")) out.push("Testing or sampling that changes or uses up the thing usually needs the other side's agreement or a court order, with a protocol (who does it, how, and whether they can watch). Ask before anything is altered.");
    if (!i.attendees) out.push("List who will come (you, an expert, a photographer) so there are no surprises at the door.");
    const s = status(i, today);
    if (s === "overdue") out.push(`Their answer was due ${answerDue(i)}. Confer in writing first; if they still won't answer, a motion to compel is the usual next step (${r.compel}).`);
    if (s === "objected") out.push(`They objected. Ask what time, manner or limits they would accept; if you can't agree, a motion to compel is the usual next step (${r.compel}).`);
    if (s === "counter" && i.counterDate) out.push(`They offered ${i.counterDate}. Accept it in writing or propose another date.`);
    if (s === "done" && !i.exhibits.length) out.push("Link the photos, video and measurements from the visit so the record shows where they came from.");
    out.push("Check your court's rules and any scheduling order. This is information, not legal advice.");
    return out;
  }

  /** The body of the request */
  function requestHtml(caseData, i, { law: l = "US", party = "Plaintiff", other = "Defendant" } = {}) {
    const r = law(l), P = t => `<p style="text-indent: 0.5in;">${t}</p>`;
    const acts = (i.actions.length ? i.actions : ["inspect"]).map(a => ACTIONS[a].toLowerCase());
    const what = `${esc(i.what)}${i.address ? `, located at ${esc(i.address)}` : ""}`;
    return [
      P(`Under ${esc(r.cite)}, ${esc(party)} requests that ${esc(i.controlledBy || other)} ${i.kind === "land" ? `permit entry onto ${what}` : `produce and permit inspection of ${what}`}, so that ${esc(party)} may ${acts.join(", ").replace(/, ([^,]*)$/, " and $1")} ${i.kind === "land" ? "the property and any object or operation on it" : "it"}.`),
      `<ol>
        <li>Time: ${esc(i.date || "[date]")}${i.time ? ` at ${esc(i.time)}` : ""}, or another date the parties agree on in writing.</li>
        <li>Length: about ${i.hours ? `${i.hours} hour${i.hours === 1 ? "" : "s"}` : "[ ] hours"}.</li>
        <li>Place: ${esc(i.address || (i.kind === "land" ? "[address]" : "where the item is kept, or another place the parties agree on"))}.</li>
        <li>Manner: ${esc(acts.join(", "))}${i.destructive ? ", under a testing protocol the parties agree on or the Court orders before any testing that alters or consumes the item" : ". Nothing will be altered, damaged or removed"}.</li>
        <li>Attending for ${esc(party)}: ${esc(i.attendees || "[names]")}. ${esc(i.controlledBy || other)} and its representatives may be present.</li>
      </ol>`,
      P(`${esc(i.controlledBy || other)} must respond in writing within ${DAYS} days after service (${esc(r.respond)}), stating whether the inspection will be permitted as requested and stating with specificity the grounds for any objection.`)
    ].join("\n");
  }

  /** The day of the visit, and their answer's due date */
  function deadlineEntries(caseData, { today = todayIso() } = {}) {
    const out = [];
    list(caseData).forEach(i => {
      const s = status(i, today), when = i.counterDate && (s === "counter" || s === "agreed") ? i.counterDate : i.date;
      if (s === "served" || s === "overdue") out.push({ id: `inspection-answer-${i.id}`, type: "discovery", kind: "inspection-answer", title: `Their answer to the inspection request (${i.what})`, due: answerDue(i),
        rule: `${DAYS} days after service (Rule 34(b)(2)(A))`, steps: ["Watch for their written answer.", "If it's late, confer in writing before any motion."], servedOn: i.servedOn, method: "", count: 1, done: false });
      if (when && when >= today && (s === "agreed" || s === "partial" || s === "counter")) out.push({ id: `inspection-${i.id}`, type: "event", kind: "inspection", title: `Inspection: ${i.what}`, due: when,
        rule: "The date agreed or ordered", steps: [i.address ? `At ${i.address}${i.time ? `, ${i.time}` : ""}.` : "Confirm the place and time.", "Bring a camera, a tape measure, and a copy of the request and their answer."], servedOn: "", method: "", count: 1, done: false });
    });
    return out;
  }

  return { RULES, KINDS, guessKind, ACTIONS, RESPONSES, STATUS_LABELS, DAYS, list, find, add, edit, remove, answerDue, status, warnings, requestHtml, deadlineEntries };
});
