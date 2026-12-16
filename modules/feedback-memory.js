// Learning from the user's own Accept and Dismiss (issue #508). Each AI suggestion the user accepts or dismisses is
// remembered on the case by feature (caseData.aiFeedback); the next request for that feature carries the two or
// three closest accepted answers as examples, and the closest dismissed ones as mistakes not to repeat. Small
// self-hosted models in particular do better with a few good examples. Nothing leaves the case: examples come only
// from the same case. Shared with Node (tests).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.FeedbackMemory = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const FEATURES = {
    "find-response": "Find response",
    "check-filings": "Check against filings"
  };
  const VERDICTS = ["accepted", "edited", "rejected"];
  const KEEP = 60;
  const str = v => (v == null ? "" : String(v));
  // #[…] citation tags are the case's links, not the request's wording
  const clip = (t, n) => { const s = str(t).replace(/#\[[^\]]*\]/g, "").replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const STOP = new Set("a an and are as at be by for from has have he her his i in is it its of on or she that the their them they this to was were will with you your admit admits deny denies request no".split(" "));
  const words = t => new Set(str(t).toLowerCase().match(/[a-z0-9]{3,}/g)?.filter(w => !STOP.has(w)) || []);

  function store(caseData, feature) {
    if (!caseData.aiFeedback || typeof caseData.aiFeedback !== "object") caseData.aiFeedback = {};
    if (!Array.isArray(caseData.aiFeedback[feature])) caseData.aiFeedback[feature] = [];
    return caseData.aiFeedback[feature];
  }

  /**
   * Remembers one decision. `request` is what was asked (the request's wording), `answer` what the AI suggested,
   * `why` the user's reason when they gave one. The newest KEEP per feature are kept.
   */
  function record(caseData, feature, { verdict, request = "", answer = "", why = "", page = "", model = "" } = {}, { now = new Date() } = {}) {
    if (!caseData || !FEATURES[feature] || !VERDICTS.includes(verdict) || !str(request).trim()) return null;
    const list = store(caseData, feature);
    const entry = { at: (now instanceof Date ? now : new Date(now)).toISOString(), verdict, request: clip(request, 400), answer: clip(answer, 600), why: clip(why, 200), page: clip(page, 80), model: clip(model, 80) };
    // The same request decided again: the newest decision counts
    const i = list.findIndex(e => e.request === entry.request && e.answer === entry.answer);
    if (i >= 0) list.splice(i, 1);
    list.push(entry);
    if (list.length > KEEP) list.splice(0, list.length - KEEP);
    return entry;
  }

  /** How alike two requests are, 0..1 (shared words over all words) */
  function likeness(a, b) {
    const A = words(a), B = words(b);
    if (!A.size || !B.size) return 0;
    let both = 0;
    A.forEach(w => { if (B.has(w)) both++; });
    return both / (A.size + B.size - both);
  }

  /**
   * The examples for one request: the closest accepted (or edited) answers and the closest dismissed ones, never the
   * request itself. With few decisions, the newest ones stand in for close ones.
   */
  function examples(caseData, feature, request, { good = 3, bad = 2 } = {}) {
    const list = (caseData && caseData.aiFeedback && caseData.aiFeedback[feature]) || [];
    const ranked = list
      .filter(e => e.request !== clip(request, 400))
      .map((e, i) => ({ e, score: likeness(request, e.request) + i / 10000 }))
      .sort((x, y) => y.score - x.score)
      .map(x => x.e);
    return {
      accepted: ranked.filter(e => e.verdict !== "rejected" && e.answer).slice(0, good),
      rejected: ranked.filter(e => e.verdict === "rejected" && e.answer).slice(0, bad)
    };
  }

  /** The examples as text for the system prompt, or "" when there are none */
  function promptText(ex) {
    if (!ex || (!ex.accepted.length && !ex.rejected.length)) return "";
    const lines = [];
    if (ex.accepted.length) {
      lines.push("Earlier in this case the user accepted these answers. Read this request the same way:");
      ex.accepted.forEach(e => lines.push(`- Request: "${e.request}" → answer: "${e.answer}"${e.page ? ` (${e.page})` : ""}`));
    }
    if (ex.rejected.length) {
      lines.push("The user dismissed these answers as wrong. Don't make the same mistake:");
      ex.rejected.forEach(e => lines.push(`- Request: "${e.request}" → wrong answer: "${e.answer}"${e.why ? ` (the user said: ${e.why})` : ""}`));
    }
    return lines.join("\n");
  }

  /** Adds the examples for `request` to a chat request's system message (a copy; the original is unchanged) */
  function withExamples(caseData, feature, request, messages, opts = {}) {
    const text = promptText(examples(caseData, feature, request, opts));
    if (!text || !Array.isArray(messages) || !messages.length || messages[0].role !== "system") return messages;
    return [{ ...messages[0], content: `${messages[0].content}\n\n${text}` }, ...messages.slice(1)];
  }

  /** Accepted, edited and dismissed per feature and model, with the share accepted */
  function stats(caseData) {
    const out = [];
    Object.entries((caseData && caseData.aiFeedback) || {}).forEach(([feature, list]) => {
      if (!FEATURES[feature] || !Array.isArray(list)) return;
      const by = new Map();
      list.forEach(e => {
        const k = e.model || "";
        if (!by.has(k)) by.set(k, { feature, label: FEATURES[feature], model: k, accepted: 0, edited: 0, rejected: 0 });
        by.get(k)[e.verdict]++;
      });
      by.forEach(r => {
        const n = r.accepted + r.edited + r.rejected;
        out.push({ ...r, total: n, rate: n ? Math.round(((r.accepted + r.edited) / n) * 100) : 0 });
      });
    });
    return out.sort((a, b) => a.label.localeCompare(b.label) || b.total - a.total);
  }

  function clear(caseData, feature = null) {
    if (!caseData || !caseData.aiFeedback) return;
    if (feature) delete caseData.aiFeedback[feature];
    else delete caseData.aiFeedback;
  }

  return { FEATURES, VERDICTS, KEEP, record, likeness, examples, promptText, withExamples, stats, clear };
});
