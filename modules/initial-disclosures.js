// Initial disclosures (issue #457): what the case already holds, gathered for the disclosures many courts require early
// in discovery: people likely to have information (from People), documents and things by category (from the
// exhibits), a damages computation (from the damages calculator) and insurance (typed by the person). When the
// disclosures are drafted, a snapshot of who and what they listed is kept, so later uploads that add people or
// documents raise a "Supplement your disclosures?" reminder listing what's new.
//
//   caseData.disclosures = { insurance, servedAt, listed: { people: [ids], documents: [uids] } }
//
// Pure logic with no DOM code, shared by the browser (window.InitialDisclosures) and the tests.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.InitialDisclosures = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const people = () => (isNode ? require("./people") : self.People);
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);
  const damages = () => (isNode ? require("./damages") : self.Damages);
  const str = v => (v == null ? "" : String(v)).trim();
  const clip = (t, n) => (t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, "")}…` : t);

  const ROLES = ["Party", "Witness", "Expert"];

  // A category for a document with no tag of its own, from its name and description
  const GUESS = [
    ["Text messages", /\b(texts?|sms|imessages?|whatsapp|messages?)\b/i],
    ["Emails", /\b(e-?mails?|inbox|\.eml|\.msg)\b/i],
    ["Photographs and video", /\b(photos?|pictures?|images?|video|\.jpe?g|\.png|\.heic|\.mp4|\.mov)\b/i],
    ["Medical records and bills", /\b(medical|hospital|doctor|clinic|diagnos|treatment|physician|x-?ray)\b/i],
    ["Financial records", /\b(bank|statement|invoice|receipt|payment|check|bill|tax|w-?2|paystub)\b/i],
    ["Contracts and agreements", /\b(contract|agreement|lease|terms|policy)\b/i],
    ["Letters and notices", /\b(letter|notice|demand)\b/i],
    ["Reports", /\b(report|police|incident)\b/i]
  ];
  const OTHER = "Other documents";

  function state(caseData) {
    if (!caseData.disclosures || typeof caseData.disclosures !== "object") caseData.disclosures = {};
    const d = caseData.disclosures;
    if (typeof d.insurance !== "string") d.insurance = "";
    return d;
  }

  const uidOf = (doc, i) => str(doc.uid) || str(doc.id) || `exhibit-${i + 1}`;
  function categoryOf(doc) {
    const custom = docs().customTags(doc);
    if (custom.length) return custom[0];
    const words = `${str(doc.name)} ${str(doc.userDescription)} ${str(doc.description)}`;
    const hit = GUESS.find(([, re]) => re.test(words));
    return hit ? hit[0] : OTHER;
  }

  /** People likely to have information: [{ id, name, role, contact, subjects }] */
  function peopleList(caseData) {
    const P = people();
    return P.kept(caseData).filter(p => ROLES.includes(p.role)).map(p => {
      const m = P.mentions(caseData, p);
      const subjects = str(p.notes) || m.events.slice(0, 3).map(e => `${e.date ? `${e.date}: ` : ""}${e.text}`).join("; ");
      return { id: p.id, name: p.name, role: p.role, organization: str(p.organization), contact: str(p.contact), subjects: clip(subjects, 400) };
    });
  }

  /** Documents and things by category: [{ category, count, items: [label], bates }] */
  function documentList(caseData) {
    const groups = new Map();
    docs().exhibits(caseData).forEach((doc, i) => {
      const cat = categoryOf(doc);
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push({ doc, label: `Exhibit ${i + 1}`, uid: uidOf(doc, i) });
    });
    const order = [...groups.keys()].sort((a, b) => (a === OTHER) - (b === OTHER) || a.localeCompare(b));
    return order.map(category => {
      const list = groups.get(category);
      const starts = list.map(x => str(x.doc.batesStart)).filter(Boolean).sort();
      const ends = list.map(x => str(x.doc.batesEnd || x.doc.batesStart)).filter(Boolean).sort();
      return {
        category, count: list.length,
        items: list.map(x => `${x.label}${str(x.doc.name) ? ` (${clip(str(x.doc.name), 80)})` : ""}`),
        uids: list.map(x => x.uid),
        bates: starts.length ? `${starts[0]}${ends.length && ends[ends.length - 1] !== starts[0] ? ` through ${ends[ends.length - 1]}` : ""}` : ""
      };
    });
  }

  /** Damages: { lines, principal, total, interest } from the calculator, or null when it has none */
  function damagesComputation(caseData, today) {
    const D = damages();
    const lines = D.kept(caseData);
    if (!lines.length) return null;
    const t = D.totals(caseData, today);
    return { lines: lines.map(l => ({ category: l.category, description: l.description, amount: l.amount, cite: l.cite, date: l.date })), principal: t.principal, interest: t.interest, total: t.total, byCategory: t.byCategory };
  }

  /** Everything the disclosures list */
  function build(caseData, { today } = {}) {
    const s = state(caseData);
    return { people: peopleList(caseData), documents: documentList(caseData), damages: damagesComputation(caseData, today), insurance: s.insurance };
  }

  /** Keeps who and what the drafted disclosures listed, so later additions can be flagged */
  function record(caseData, { now = new Date() } = {}) {
    const s = state(caseData);
    const b = build(caseData);
    s.servedAt = now.toISOString();
    s.listed = { people: b.people.map(p => p.id), documents: b.documents.flatMap(d => d.uids) };
    return s;
  }

  /** What's been added since the disclosures were drafted: { people: [names], documents: [labels] }, or null before any */
  function whatsNew(caseData) {
    const s = caseData && caseData.disclosures;
    if (!s || !s.servedAt || !s.listed) return null;
    const have = { people: new Set(s.listed.people || []), documents: new Set(s.listed.documents || []) };
    const newPeople = peopleList(caseData).filter(p => !have.people.has(p.id)).map(p => p.name);
    const newDocs = [];
    docs().exhibits(caseData).forEach((doc, i) => { if (!have.documents.has(uidOf(doc, i))) newDocs.push(`Exhibit ${i + 1}${str(doc.name) ? ` (${clip(str(doc.name), 60)})` : ""}`); });
    return { people: newPeople, documents: newDocs, any: newPeople.length + newDocs.length > 0 };
  }

  return { ROLES, OTHER, state, categoryOf, peopleList, documentList, damagesComputation, build, record, whatsNew };
});
