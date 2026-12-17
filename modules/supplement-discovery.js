// Supplement discovery answers (#758): answers to the other side's requests have to be updated when they turn out
// incomplete or wrong (Fed. R. Civ. P. 26(e); O.C.G.A. § 9-11-26(e)), and a witness or document never disclosed can
// be kept out (Fed. R. Civ. P. 37(c)(1)). This finds answers that promised more ("will supplement"), people and
// documents added to the case since an answer was served, and witnesses never named; the person writes the update,
// and the supplemental response is drafted with only the changed answers, numbered as served.
//
//   caseData.supplements = {
//     answered: { [kind]: { on, people: [ids], documents: [uids] } },   // a snapshot when the answers were served
//     drafts:   { "<kind>:<number>": text },                            // the update to each answer, not yet served
//     served:   [{ id S1, on, items: [{ kind, number }] }] }
//
// Pure logic with no DOM code, shared by the browser (window.SupplementDiscovery) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SupplementDiscovery = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const dr = () => (isNode ? require("./discovery-response") : self.DiscoveryResponse);
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const disclosures = () => (isNode ? require("./initial-disclosures") : self.InitialDisclosures);
  const str = v => (v == null ? "" : String(v)).trim();
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isDate = d => /^\d{4}-\d{2}-\d{2}$/.test(str(d));
  const isGA = law => str(law).toUpperCase() === "GA";

  const KINDS = { interrogatories: "Interrogatory", documentRequests: "Request for Production", admissions: "Request for Admission" };
  const PROMISE = /\b(?:will (?:be )?supplement\w*|to be supplemented|reserves? the right to (?:supplement|amend)|investigation (?:is )?(?:continu\w+|ongoing)|discovery (?:is )?(?:continu\w+|ongoing)|will (?:be )?produced?|to be produced|at a later (?:date|time)|once (?:received|obtained|available)|not yet (?:received|available))\b/i;
  const ABOUT_PEOPLE = /\b(?:identify|persons?|people|individuals?|witness\w*|knowledge|experts?|contact information)\b/i;
  const STOP = new Set("about after again against also and any are because been before being between both but can could did does doing documents document each every for from further had has have having here into its itself just more most other our out over own same should some such than that the their theirs them then there these they this those through under until very was were what when where which while who whom why will with would you your yours all request requests produce copies copy including related relating regarding concerning plaintiff defendant".split(" "));
  const words = t => new Set(str(t).toLowerCase().match(/[a-z][a-z'-]{3,}/g)?.filter(w => !STOP.has(w)) || []);
  const BROAD = /\ball (?:documents|communications|records|photographs|photos|emails|texts|messages)\b(?![^.]{0,80}\b(?:regarding|relating|concerning|about|of|from|between|to)\b)/i;

  function state(caseData) {
    const s = caseData.supplements && typeof caseData.supplements === "object" && !Array.isArray(caseData.supplements) ? caseData.supplements : {};
    s.answered = s.answered && typeof s.answered === "object" ? s.answered : {};
    s.drafts = s.drafts && typeof s.drafts === "object" ? s.drafts : {};
    s.served = Array.isArray(s.served) ? s.served.filter(x => x && typeof x === "object") : [];
    caseData.supplements = s;
    return s;
  }

  const rule = law => (isGA(law) ? "O.C.G.A. § 9-11-26(e)" : "Fed. R. Civ. P. 26(e)");
  const uidOf = (doc, i) => str(doc.uid) || str(doc.id) || `exhibit-${i + 1}`;
  const key = (kind, number) => `${kind}:${number}`;
  const theirRequests = (caseData, kind) => { try { return dr().entries(caseData, kind); } catch { return []; } };
  const witnesses = caseData => { try { return disclosures().peopleList(caseData); } catch { return []; } };

  /** Records the date our answers of one kind were served and what the case held then, so later additions show */
  function markAnswered(caseData, kind, on) {
    if (!KINDS[kind]) return { error: "Pick interrogatories, requests for production or requests for admission." };
    if (!isDate(on)) return { error: "Enter the date your answers were served." };
    const s = state(caseData);
    const documents = [];
    docs().exhibits(caseData).forEach((d, i) => documents.push(uidOf(d, i)));
    s.answered[kind] = { on, people: witnesses(caseData).map(p => p.id), documents };
    return { answered: s.answered[kind] };
  }

  /** Served supplements after `on` that covered this answer */
  const updatedAfter = (s, kind, number, on) => s.served.some(x => (!on || str(x.on) >= on) && (x.items || []).some(i => i.kind === kind && Number(i.number) === Number(number)));

  /** Answers that said more was coming ("will supplement", "investigation continues") and were never updated */
  function promised(caseData) {
    const s = state(caseData);
    return Object.keys(KINDS).flatMap(kind => theirRequests(caseData, kind)
      .filter(e => PROMISE.test(e.response) && !updatedAfter(s, kind, e.number, (s.answered[kind] || {}).on))
      .map(e => ({ kind, number: e.number, text: e.text, response: e.response, phrase: (e.response.match(PROMISE) || [""])[0] })));
  }

  /** People and documents added since each kind's answers were served, matched to the requests they may answer */
  function newSince(caseData) {
    const s = state(caseData), out = [];
    const exhibits = docs().exhibits(caseData).map((d, i) => ({ uid: uidOf(d, i), label: `Exhibit ${i + 1}${str(d.name) ? ` (${str(d.name).slice(0, 60)})` : ""}`, words: words(`${str(d.name)} ${str(d.userDescription)} ${str(d.description)} ${(d.tags || []).join(" ")}`) }));
    const folks = witnesses(caseData);
    Object.keys(KINDS).forEach(kind => {
      const a = s.answered[kind];
      if (!a || kind === "admissions") return;
      const knownP = new Set(a.people || []), knownD = new Set(a.documents || []);
      const addedPeople = folks.filter(p => !knownP.has(p.id));
      const addedDocs = exhibits.filter(d => !knownD.has(d.uid));
      theirRequests(caseData, kind).forEach(e => {
        const w = words(e.text), hits = [];
        if (kind === "interrogatories" && ABOUT_PEOPLE.test(e.text)) addedPeople.forEach(p => hits.push({ type: "person", id: p.id, label: `${p.name} (${p.role})` }));
        if (kind === "documentRequests") addedDocs.forEach(d => { if (BROAD.test(e.text) || [...d.words].some(x => w.has(x))) hits.push({ type: "document", id: d.uid, label: d.label }); });
        if (hits.length && !updatedAfter(s, kind, e.number, a.on)) out.push({ kind, number: e.number, text: e.text, answeredOn: a.on, added: hits });
      });
    });
    return out;
  }

  /** Witnesses (People: party, witness, expert) never named in our answers or our initial disclosures */
  function undisclosed(caseData) {
    const answered = Object.keys(KINDS).flatMap(k => theirRequests(caseData, k).map(e => e.response)).join("\n").toLowerCase();
    const st = state(caseData);
    const drafts = [...Object.values(st.drafts), ...st.served.flatMap(x => (x.items || []).map(i => str(i.update)))].join("\n").toLowerCase();
    const listed = new Set(((caseData.disclosures || {}).listed || {}).people || []);
    const byId = new Map((caseData.people || []).filter(p => p && p.id).map(p => [p.id, p]));
    return witnesses(caseData).filter(p => p.role !== "Party").filter(p => {
      if (listed.has(p.id)) return false;
      const names = [p.name, ...((byId.get(p.id) || {}).aliases || [])].map(n => str(n).toLowerCase()).filter(n => n.length > 2);
      const last = str(p.name).split(/\s+/).pop().toLowerCase();
      return !names.some(n => answered.includes(n) || drafts.includes(n)) && !(last.length > 3 && answered.includes(last));
    }).map(p => ({ id: p.id, name: p.name, role: p.role }));
  }

  function setDraft(caseData, kind, number, text) {
    if (!KINDS[kind]) return { error: "Unknown kind of request." };
    const entry = theirRequests(caseData, kind).find(e => Number(e.number) === Number(number));
    if (!entry) return { error: `There's no ${KINDS[kind].toLowerCase()} No. ${number} from the other side.` };
    const s = state(caseData), k = key(kind, entry.number), t = str(text).slice(0, 6000);
    if (t) s.drafts[k] = t; else delete s.drafts[k];
    return { ok: true, key: k };
  }

  /** The updates waiting to be served, in served order: [{ kind, number, text, response, update }] */
  function pending(caseData) {
    const s = state(caseData);
    return Object.keys(KINDS).flatMap(kind => theirRequests(caseData, kind)
      .filter(e => s.drafts[key(kind, e.number)])
      .map(e => ({ kind, number: e.number, text: e.text, response: e.response, update: s.drafts[key(kind, e.number)] })));
  }

  /** Logs the supplement as served: the drafts move to the record and each kind's snapshot is refreshed */
  function recordServed(caseData, on) {
    if (!isDate(on)) return { error: "Enter the date the supplement was served." };
    const items = pending(caseData);
    if (!items.length) return { error: "Write at least one update first." };
    const s = state(caseData);
    const n = s.served.reduce((x, r) => Math.max(x, Number(str(r.id).replace(/\D/g, "")) || 0), 0) + 1;
    const record = { id: `S${n}`, on, items: items.map(i => ({ kind: i.kind, number: i.number, update: i.update })) };
    s.served.push(record);
    [...new Set(items.map(i => i.kind))].forEach(kind => { if (s.answered[kind]) markAnswered(caseData, kind, on); });
    s.drafts = {};
    return { served: record };
  }

  function review(caseData, { law = "US" } = {}) {
    const p = promised(caseData), n = newSince(caseData), u = undisclosed(caseData);
    const warnings = [];
    const unmarked = Object.keys(KINDS).filter(k => theirRequests(caseData, k).some(e => e.response) && !state(caseData).answered[k]);
    if (unmarked.length) warnings.push(`Add the date you served your ${unmarked.map(k => KINDS[k].toLowerCase().replace(/^request for /, "") + (k === "interrogatories" ? " answers" : " responses")).join(" and ")} so new people and documents added later can be flagged.`);
    if (u.length) warnings.push(`${u.length === 1 ? "1 witness isn't" : `${u.length} witnesses aren't`} named in your answers or disclosures (${u.slice(0, 4).map(x => x.name).join(", ")}${u.length > 4 ? ", …" : ""}). A witness who was never disclosed can be kept from testifying${isGA(law) ? "" : " (Fed. R. Civ. P. 37(c)(1))"}.`);
    warnings.push(isGA(law)
      ? "In Georgia you must update answers that identify people with knowledge or expert witnesses, and any answer you learn was wrong or is no longer true (O.C.G.A. § 9-11-26(e)). Courts can exclude what wasn't disclosed."
      : "You must update an answer in a timely manner when you learn it is incomplete or incorrect, unless the other side already learned the information in discovery or in writing (Fed. R. Civ. P. 26(e)(1)(A)).");
    warnings.push("This is information, not legal advice.");
    return { promised: p, newSince: n, undisclosed: u, pending: pending(caseData), served: state(caseData).served, rule: rule(law), warnings };
  }

  /** The body of the supplemental response: only the changed answers, numbered as served */
  function responseHtml(caseData, { law = "US", party = "Plaintiff" } = {}) {
    const items = pending(caseData);
    const P = t => `<p style="text-indent: 0.5in;">${t}</p>`;
    const kinds = [...new Set(items.map(i => i.kind))].map(k => `${KINDS[k].toLowerCase().replace("request", "requests").replace("interrogatory", "interrogatories")}`);
    return [
      P(`${esc(party)} supplements the responses to the ${esc(kinds.join(" and "))} served by the opposing party, as required by ${esc(rule(law))}. Each response not listed below stands as originally served.`),
      ...items.map(i => `<p style="margin-top: 12pt;"><strong>${esc(KINDS[i.kind].toUpperCase())} NO. ${esc(i.number)}:</strong> ${esc(i.text)}</p>
        ${i.response ? `<p><strong>ORIGINAL RESPONSE:</strong> ${esc(i.response)}</p>` : ""}
        <p><strong>SUPPLEMENTAL RESPONSE:</strong> ${esc(i.update).replace(/\n/g, "<br>")}</p>`),
      P(`${esc(party)} reserves the right to further supplement these responses as required by ${esc(rule(law))}.`)
    ].join("\n");
  }

  return { KINDS, PROMISE, state, rule, markAnswered, promised, newSince, undisclosed, setDraft, pending, recordServed, review, responseHtml };
});
