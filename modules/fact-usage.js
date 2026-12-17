// Shared module: FactUsage (#634). Facts in the chronology end up in many drafts. This finds which draft paragraphs
// repeat each fact (close text matches, with the exhibit tags left out), keeps a snapshot of the facts a draft used
// when it was written, and lists the ones that changed since, with the sentence to update. Pure logic.
//   timeline item: fid (stable id, added here)   draft: factSnap = { [fid]: { event, date } }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FactUsage = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const JR = () => (isNode ? require("./judge-review") : self.JudgeReview);
  const str = v => (v == null ? "" : String(v));
  const STOP = new Set("the and that with from this have has had was were are for not but his her their them they she him you your our who what when where which into onto upon about after before than then there here also been being does did said says would could should will shall may might must its it's an a of to in on at by as or if so no yes be is".split(" "));

  const core = text => str(text).replace(/#\[[^\]]*\]/g, " ").replace(/§\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  const words = text => [...new Set(core(text).toLowerCase().replace(/[^\p{L}\p{N}$]+/gu, " ").split(" ").filter(w => w.length >= 3 && !STOP.has(w)))];
  const squash = text => core(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const sentences = text => str(text).split(/(?<=[.!?])\s+(?=[A-Z"“(])/).map(s => s.trim()).filter(Boolean);
  const eventOf = t => (t && typeof t === "object" ? str(t.event) : str(t));

  /** Gives each chronology fact a stable id (fid); ids aren't reused after a fact is deleted */
  function ensureIds(caseData) {
    const list = Array.isArray(caseData.timeline) ? caseData.timeline : [];
    let max = list.reduce((m, t) => Math.max(m, Number(str(t && t.fid).replace(/\D/g, "")) || 0), Number(caseData.factIdNext) || 0);
    list.forEach(t => { if (t && typeof t === "object" && !t.fid) t.fid = `f${++max}`; });
    if (max) caseData.factIdNext = max;
    return list;
  }

  /** How well a sentence repeats a fact: 1 when it contains the whole fact, else the share of its words */
  function score(sentence, factText) {
    const fw = words(factText);
    if (fw.length < 4) return 0;
    const sq = squash(factText);
    if (sq.length >= 25 && squash(sentence).includes(sq)) return 1;
    const sw = new Set(words(sentence));
    return fw.filter(w => sw.has(w)).length / fw.length;
  }
  const THRESHOLD = 0.75;

  /** Every draft sentence that repeats a fact text: [{ draftId, title, paragraph, sentence, score }] */
  function usesOf(caseData, factText, { drafts = caseData.drafts || [] } = {}) {
    const out = [];
    for (const d of drafts) {
      for (const p of JR().paragraphs(d.html)) {
        let best = null;
        for (const s of sentences(p.text)) {
          const sc = score(s, factText);
          if (sc >= THRESHOLD && (!best || sc > best.score)) best = { sentence: s, score: sc };
        }
        if (best) out.push({ draftId: d.id, title: str(d.title), paragraph: p.n, ...best });
      }
    }
    return out;
  }

  let cache = { key: "", map: null };
  /** fid → uses, for every fact (cached until the drafts or the facts change) */
  function index(caseData) {
    const facts = ensureIds(caseData);
    const drafts = (caseData.drafts || []).filter(d => d && d.html);
    const key = drafts.map(d => `${d.id}@${d.updatedAt || ""}@${str(d.html).length}`).join("|") + "#" + facts.map(t => `${t && t.fid}:${eventOf(t).length}:${squash(eventOf(t)).slice(0, 12)}`).join("|");
    if (cache.key === key && cache.map) return cache.map;
    // Sentences once per draft, with an index from word to sentence, so each fact only scores its candidates
    const sents = [];
    const byWord = new Map();
    drafts.forEach(d => JR().paragraphs(d.html).forEach(p => sentences(p.text).forEach(s => {
      const i = sents.push({ draftId: d.id, title: str(d.title), paragraph: p.n, sentence: s, words: new Set(words(s)), sq: squash(s) }) - 1;
      sents[i].words.forEach(w => { if (!byWord.has(w)) byWord.set(w, []); byWord.get(w).push(i); });
    })));
    const map = new Map();
    facts.forEach(t => {
      if (!t || typeof t !== "object") return;
      const fw = words(t.event);
      if (fw.length < 4) { map.set(t.fid, []); return; }
      const rare = fw.slice().sort((a, b) => (byWord.get(a) || []).length - (byWord.get(b) || []).length);
      // A match has at least 75% of the words, so it has one of the rarest quarter-plus-one
      const cand = new Set();
      rare.slice(0, Math.floor(fw.length * (1 - THRESHOLD)) + 1).forEach(w => (byWord.get(w) || []).forEach(i => cand.add(i)));
      const sq = squash(t.event);
      const best = new Map();
      cand.forEach(i => {
        const s = sents[i];
        const sc = sq.length >= 25 && s.sq.includes(sq) ? 1 : fw.filter(w => s.words.has(w)).length / fw.length;
        if (sc < THRESHOLD) return;
        const k = `${s.draftId}#${s.paragraph}`;
        if (!best.has(k) || best.get(k).score < sc) best.set(k, { draftId: s.draftId, title: s.title, paragraph: s.paragraph, sentence: s.sentence, score: sc });
      });
      map.set(t.fid, [...best.values()]);
    });
    cache = { key, map };
    return map;
  }

  /** The drafts a fact is used in: [{ draftId, title, paragraphs: [{ paragraph, sentence }] }] */
  function draftsFor(caseData, fact) {
    const uses = index(caseData).get(fact && fact.fid) || [];
    const by = new Map();
    uses.forEach(u => {
      if (!by.has(u.draftId)) by.set(u.draftId, { draftId: u.draftId, title: u.title, paragraphs: [] });
      by.get(u.draftId).paragraphs.push({ paragraph: u.paragraph, sentence: u.sentence });
    });
    return [...by.values()];
  }

  /** Remembers the facts a draft uses as they read now */
  function snapshot(caseData, draft) {
    if (!draft) return {};
    const facts = ensureIds(caseData);
    const map = index(caseData);
    const snap = {};
    facts.forEach(t => {
      if (!t || typeof t !== "object") return;
      if ((map.get(t.fid) || []).some(u => u.draftId === draft.id)) snap[t.fid] = { event: str(t.event), date: str(t.date) };
    });
    draft.factSnap = snap;
    return snap;
  }

  /**
   * The facts a draft used that changed since (or were deleted): [{ fid, before, after, sentence, suggestion }].
   * suggestion: the sentence with the old fact text swapped for the new, when the draft repeats it word for word.
   * A draft with no snapshot yet gets one now, so nothing reads as changed.
   */
  function changed(caseData, draft) {
    if (!draft) return [];
    if (!draft.factSnap) { snapshot(caseData, draft); return []; }
    const facts = ensureIds(caseData);
    const out = [];
    Object.entries(draft.factSnap).forEach(([fid, before]) => {
      const now = facts.find(t => t && t.fid === fid);
      const after = now ? { event: str(now.event), date: str(now.date) } : null;
      if (after && after.event === before.event && after.date === before.date) return;
      const use = usesOf(caseData, before.event, { drafts: [draft] }).sort((a, b) => b.score - a.score)[0];
      if (!use) return; // the draft no longer repeats it
      let suggestion = null;
      if (after) {
        const oldCore = core(before.event).replace(/[.\s]+$/, "");
        const newCore = core(after.event).replace(/[.\s]+$/, "");
        if (oldCore && use.sentence.includes(oldCore)) suggestion = use.sentence.replace(oldCore, newCore);
        if (before.date && after.date && before.date !== after.date) suggestion = (suggestion || use.sentence).split(before.date).join(after.date);
        if (suggestion === use.sentence) suggestion = null;
      }
      out.push({ fid, before, after, sentence: use.sentence, suggestion });
    });
    return out;
  }

  const escHtml = v => str(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  /** Puts suggested sentences into the draft's HTML; returns { html, applied } */
  function applySuggestions(html, list) {
    let h = str(html);
    let applied = 0;
    (list || []).forEach(c => {
      if (!c.suggestion) return;
      for (const [a, b] of [[c.sentence, c.suggestion], [escHtml(c.sentence), escHtml(c.suggestion)]]) {
        if (h.includes(a)) { h = h.replace(a, b); applied++; return; }
      }
    });
    return { html: h, applied };
  }

  return { ensureIds, core, words, score, usesOf, index, draftsFor, snapshot, changed, applySuggestions, THRESHOLD };
});
