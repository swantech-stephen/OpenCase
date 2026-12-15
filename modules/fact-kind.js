// Chronology entries come in two kinds, besides plain ones:
//   testimony: a person's account, told at length in their own words (an "infodump"). It is the source, not a
//              request: it stays out of the requests for admission and the pleadings.
//   atomic:    one fact, one sentence, that the other side can admit or deny with a word.
// atomize turns a testimony entry into suggested atomic facts (each tied to the exact words it comes from); the
// person accepts them and they are added after the testimony. A long testimony is split into parts so a small
// model reads each with its whole attention. Pure: shared with Node tests.
//
//   item.kind = "atomic" | "testimony"; item.tid (a testimony's id); item.fromTestimony (an atomic fact's source)
//   item.atoms = [{ id, date, event, quote, status: "pending" | "added" | "dismissed" }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FactKind = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const str = v => (v == null ? "" : String(v));
  const KINDS = ["atomic", "testimony"];
  const LABELS = { atomic: "Atomic", testimony: "Testimony" };
  const TITLES = { atomic: "One fact that can be admitted or denied", testimony: "An account in the person's own words, to split into atomic facts" };
  const PART_SIZE = 2400;       // characters of testimony one request reads
  const MAX_TESTIMONY = 60000;
  let seq = 0;
  const newId = p => `${p}-${Date.now().toString(36)}-${(seq++).toString(36)}`;
  const norm = s => str(s).normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

  const kindOf = item => (item && typeof item === "object" && KINDS.includes(item.kind) ? item.kind : "");
  const isTestimony = item => kindOf(item) === "testimony";

  function setKind(item, kind) {
    if (!item || typeof item !== "object") return "";
    if (KINDS.includes(kind)) item.kind = kind; else delete item.kind;
    if (item.kind === "testimony" && !item.tid) item.tid = newId("tm");
    return kindOf(item);
  }

  /** The testimony in parts of about PART_SIZE characters, broken at paragraphs, then sentences */
  function parts(text, size = PART_SIZE) {
    const t = str(text).replace(/\r/g, "").trim().slice(0, MAX_TESTIMONY);
    if (!t) return [];
    const pieces = t.split(/\n\s*\n/).flatMap(p => (p.length > size ? p.match(/[^.!?\n]+[.!?]*["')\]]*\s*|\S+\s*/g) || [p] : [p + "\n\n"]));
    const out = [];
    let cur = "";
    pieces.forEach(p => {
      if (cur && cur.length + p.length > size) { out.push(cur.trim()); cur = ""; }
      cur += p;
      while (cur.length > size * 1.5) { out.push(cur.slice(0, size).trim()); cur = cur.slice(size); }
    });
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  const SCHEMA = {
    type: "json_schema",
    json_schema: {
      name: "atomic_facts", strict: true,
      schema: {
        type: "object", additionalProperties: false, required: ["facts"],
        properties: { facts: { type: "array", items: { type: "object", additionalProperties: false, required: ["date", "fact", "quote"], properties: {
          date: { type: "string", description: "YYYY-MM-DD, YYYY-MM or YYYY when the testimony gives it, else empty" },
          fact: { type: "string", description: "One fact, one sentence, that can be admitted or denied" },
          quote: { type: "string", description: "The words of the testimony this fact comes from, copied exactly" } } } } }
      }
    }
  };

  /** The request for one part of a testimony. speaker: whose account it is ("I" in the text). */
  function messages(part, { speaker = "", otherSide = "", date = "", before = "", today = new Date().toISOString().slice(0, 10), known = [] } = {}) {
    return [
      { role: "system", content: [
        "You split a person's account into atomic facts for requests for admission. You add nothing and you give no legal advice.",
        "An atomic fact is ONE sentence stating ONE thing: one person, one act or statement, one time and place. If a sentence in the account says two things, write two facts.",
        "Each fact must stand on its own: use names, not \"he\", \"she\", \"they\" or \"I\"; put the date in the sentence when the account gives one.",
        "Each fact must be something the other side can answer with \"admitted\" or \"denied\": what happened, who did or said it, when, where, how much. Quote spoken or written words exactly when the account does.",
        "Leave out opinions, feelings, guesses, reasons, arguments and legal conclusions (\"breached\", \"negligent\", \"harassed\", \"illegal\"). State the plain event behind them if the account gives it; otherwise skip it.",
        "Use only what the account says, in its own words where you can. For each fact, copy into quote the exact words of the account it comes from.",
        speaker ? `The account is ${speaker}'s: "I", "me" and "my" mean ${speaker}.` : "",
        otherSide ? `The other side is ${otherSide}.` : "",
        `Today is ${today}. Use a date only when the account gives one${date ? ` (the entry is dated ${date})` : ""}; relative dates count from the last date given.`,
        known.length ? "Skip facts already listed under \"Already in the chronology\"." : ""
      ].filter(Boolean).join("\n") },
      { role: "user", content: [
        known.length ? `Already in the chronology:\n${known.slice(-30).map(k => `- ${str(k).slice(0, 160)}`).join("\n")}` : "",
        before ? `Just before this part, the account said (for names and dates only; don't make facts from it):\n…${str(before).slice(-400)}` : "",
        `The account:\n${part}`
      ].filter(Boolean).join("\n\n") }
    ];
  }

  /** The model's facts for a testimony, kept only when their quote is really in it, without repeats */
  function clean(reply, testimony, existing = []) {
    const list = reply && Array.isArray(reply.facts) ? reply.facts : [];
    const said = norm(testimony);
    const seen = new Set(existing.map(e => norm(e)));
    return list.map(f => ({
      date: /^\d{4}(-\d{2}(-\d{2})?)?$/.test(str(f.date).trim()) ? str(f.date).trim() : "",
      event: str(f.fact || f.event).replace(/\s+/g, " ").trim().slice(0, 500),
      quote: str(f.quote).replace(/\s+/g, " ").trim().slice(0, 600)
    })).filter(f => {
      const k = norm(f.event);
      if (!k || !f.quote || !said.includes(norm(f.quote)) || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  /** Stores the suggestions on the testimony entry (replacing ones still waiting); returns those added */
  function suggest(item, facts) {
    if (!isTestimony(item)) return [];
    if (!item.tid) item.tid = newId("tm");
    const kept = (Array.isArray(item.atoms) ? item.atoms : []).filter(a => a.status !== "pending");
    const have = new Set(kept.map(a => norm(a.event)));
    const added = facts.filter(f => !have.has(norm(f.event))).map(f => ({ id: newId("at"), date: f.date, event: f.event, quote: f.quote, status: "pending" }));
    item.atoms = [...kept, ...added];
    return added;
  }

  const pending = item => (item && Array.isArray(item.atoms) ? item.atoms.filter(a => a.status === "pending") : []);

  /**
   * Adds suggested atomic facts (all waiting ones, or those in ids) to the chronology, right after the testimony
   * and the atomic facts already made from it. Returns { added: n } or { error }.
   */
  function accept(caseData, index, ids = null) {
    const list = caseData.timeline || [];
    const item = list[index];
    if (!isTestimony(item)) return { error: "That entry isn't testimony." };
    const want = pending(item).filter(a => !ids || ids.includes(a.id));
    if (!want.length) return { error: "No suggested facts are waiting on that entry." };
    let at = index + 1;
    while (at < list.length && list[at] && list[at].fromTestimony === item.tid) at++;
    const made = want.map(a => ({ date: a.date || "", event: a.event, status: "Pending", response: "", ...(item.servedBy ? { servedBy: item.servedBy } : {}), kind: "atomic", fromTestimony: item.tid }));
    list.splice(at, 0, ...made);
    want.forEach(a => { a.status = "added"; });
    return { added: made.length, at };
  }

  function dismiss(item, id) {
    const a = pending(item).find(x => x.id === id);
    if (!a) return false;
    a.status = "dismissed";
    return true;
  }

  /** How many atomic facts in the chronology came from this testimony */
  const madeFrom = (caseData, item) => (item && item.tid ? (caseData.timeline || []).filter(t => t && t.fromTestimony === item.tid).length : 0);

  return { KINDS, LABELS, TITLES, PART_SIZE, SCHEMA, kindOf, isTestimony, setKind, parts, messages, clean, suggest, pending, accept, dismiss, madeFrom };
});
