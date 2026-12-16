// Amending a pleading (#456): start from the filed complaint's numbered paragraphs, edit them in place,
// export a clean copy and a redline against the filed version, and on filing move the case to match:
// facts and counts tied to paragraphs follow their new numbers, new counts are added, dropped counts are
// marked (never deleted), and references to old paragraph numbers in the requests, responses and the
// answer are flagged for review rather than renumbered. The response to the amended pleading becomes a
// deadline. Pure logic, shared with Node.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AmendPleading = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const Ingest = () => (isNode ? require("./complaint-ingest") : self.ComplaintIngest);
  const Rules = () => (isNode ? require("./deadline-rules") : self.DeadlineRules);
  const Jur = () => (isNode ? require("./jurisdictions") : self.Jurisdictions);
  const str = (v) => (v == null ? "" : String(v)).trim();
  const squash = (s) => str(s).toLowerCase().replace(/\s+/g, " ");
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  // Time to respond to an amended pleading, entered from memory: check the court's rules
  const RESPONSE = {
    US: { days: 14, cite: "Fed. R. Civ. P. 15(a)(3)", note: "or the time left to answer the original, whichever is later" },
    GA: { days: 15, cite: "O.C.G.A. § 9-11-15(a)", note: "when a response is required" },
    FL: { days: 10, cite: "Fla. R. Civ. P. 1.190(a)", note: "" }
  };
  function responseRule(caseData) {
    let id = "";
    try { const j = Jur().forCase(caseData); id = str(j && j.id); } catch { id = str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction); }
    if (RESPONSE[id]) return { ...RESPONSE[id], known: true };
    return { days: 0, cite: "", note: "", known: false };
  }

  /** A fresh draft from the filed pleading's paragraphs ({ number, text, heading, section, countLabel }). */
  function start(paras, { docId = "", label = "Complaint", kind = "complaint", today = "" } = {}) {
    const base = (paras || []).filter(p => p && Number(p.number) > 0).map(p => ({
      number: Number(p.number), text: str(p.text), heading: str(p.heading), section: str(p.section), countLabel: str(p.countLabel)
    }));
    return {
      docId, label, kind, startedAt: today,
      base,
      paragraphs: base.map(p => ({ from: p.number, text: p.text, heading: p.heading, section: p.section, countLabel: p.countLabel }))
    };
  }

  // Editing the draft: paragraphs are numbered by their place, so inserting or removing renumbers the rest
  function edit(draft, index, text) { if (draft.paragraphs[index]) draft.paragraphs[index].text = str(text); return draft; }
  function insert(draft, afterIndex, text = "", { heading, section, countLabel } = {}) {
    const near = draft.paragraphs[afterIndex] || draft.paragraphs[draft.paragraphs.length - 1] || {};
    const p = { from: null, text: str(text), heading: heading != null ? str(heading) : str(near.heading),
      section: section != null ? str(section) : str(near.section), countLabel: countLabel != null ? str(countLabel) : str(near.countLabel) };
    draft.paragraphs.splice(Math.max(0, Math.min(afterIndex + 1, draft.paragraphs.length)), 0, p);
    return draft;
  }
  function remove(draft, index) { draft.paragraphs.splice(index, 1); return draft; }

  /** The draft's paragraphs with their new numbers: [{ number, from, text, heading, section, countLabel }]. */
  function numbered(draft) {
    return (draft && draft.paragraphs || []).map((p, i) => ({ ...p, number: i + 1 }));
  }

  /**
   * What moved: { map: {old: new}, renumbered: [{from,to}], changed: [{from,to}], added: [to], removed: [from],
   * countsAdded: [title], countsDropped: [title] }.
   */
  function changes(draft) {
    const now = numbered(draft);
    const baseBy = new Map((draft.base || []).map(p => [p.number, p]));
    const map = {}, renumbered = [], changed = [], added = [];
    now.forEach(p => {
      if (p.from == null || !baseBy.has(p.from)) { added.push(p.number); return; }
      map[p.from] = p.number;
      if (p.from !== p.number) renumbered.push({ from: p.from, to: p.number });
      if (squash(baseBy.get(p.from).text) !== squash(p.text)) changed.push({ from: p.from, to: p.number });
    });
    const removed = (draft.base || []).map(p => p.number).filter(n => !(n in map));
    const titles = (list) => [...new Set(list.filter(p => p.section === "count" && p.countLabel).map(p => p.countLabel))];
    const before = titles(draft.base || []), after = titles(now);
    return {
      map, renumbered, changed, added, removed,
      countsAdded: after.filter(t => !before.some(b => squash(b) === squash(t))),
      countsDropped: before.filter(t => !after.some(a => squash(a) === squash(t)))
    };
  }

  /** The amended pleading as plain text, headings kept. */
  function cleanText(draft) {
    let heading = null;
    const out = [];
    numbered(draft).forEach(p => {
      if (p.heading && p.heading !== heading) { out.push(p.heading.toUpperCase()); heading = p.heading; }
      out.push(`${p.number}. ${p.text}`);
    });
    return out.join("\n\n");
  }

  // Word diff of one paragraph: [{ op: "=" | "-" | "+", text }]
  function wordDiff(a, b) {
    const A = str(a).split(/\s+/).filter(Boolean), B = str(b).split(/\s+/).filter(Boolean);
    const n = A.length, m = B.length;
    if (n * m > 400000) return [{ op: "-", text: A.join(" ") }, { op: "+", text: B.join(" ") }];
    const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = [];
    const push = (op, w) => { const last = out[out.length - 1]; if (last && last.op === op) last.text += ` ${w}`; else out.push({ op, text: w }); };
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j]) { push("=", A[i]); i++; j++; }
      else if (L[i + 1][j] >= L[i][j + 1]) push("-", A[i++]);
      else push("+", B[j++]);
    }
    while (i < n) push("-", A[i++]);
    while (j < m) push("+", B[j++]);
    return out;
  }

  /**
   * The redline against the filed version, as HTML: removed words struck, added words underlined, removed
   * paragraphs struck whole, the old number shown where it changed.
   */
  function redlineHtml(draft, { esc = (s) => String(s) } = {}) {
    const baseBy = new Map((draft.base || []).map(p => [p.number, p]));
    const now = numbered(draft);
    const kept = new Set(now.filter(p => p.from != null).map(p => p.from));
    const html = [];
    let heading = null;
    const head = (h) => { if (h && h !== heading) { html.push(`<h3>${esc(h.toUpperCase())}</h3>`); heading = h; } };
    const dropped = (n) => `<p class="rl-para rl-removed"><del>${n}. ${esc(baseBy.get(n).text)}</del></p>`;
    let nextBase = 0;
    const baseOrder = (draft.base || []).map(p => p.number);
    const flushRemovedBefore = (from) => {
      while (nextBase < baseOrder.length && (from == null ? false : baseOrder[nextBase] < from)) {
        const n = baseOrder[nextBase++];
        if (!kept.has(n)) { head(baseBy.get(n).heading); html.push(dropped(n)); }
      }
    };
    now.forEach(p => {
      if (p.from != null) { flushRemovedBefore(p.from); if (baseOrder[nextBase] === p.from) nextBase++; }
      head(p.heading);
      const num = p.from == null ? `<ins>${p.number}.</ins>` : p.from !== p.number ? `<del>${p.from}.</del> <ins>${p.number}.</ins>` : `${p.number}.`;
      const body = p.from == null || !baseBy.has(p.from) ? `<ins>${esc(p.text)}</ins>`
        : wordDiff(baseBy.get(p.from).text, p.text).map(d => d.op === "=" ? esc(d.text) : d.op === "-" ? `<del>${esc(d.text)}</del>` : `<ins>${esc(d.text)}</ins>`).join(" ");
      html.push(`<p class="rl-para${p.from == null ? " rl-added" : ""}">${num} ${body}</p>`);
    });
    while (nextBase < baseOrder.length) { const n = baseOrder[nextBase++]; if (!kept.has(n)) { head(baseBy.get(n).heading); html.push(dropped(n)); } }
    return html.join("\n");
  }

  // "paragraph 12", "paragraphs 3 through 5", "¶ 7", "¶¶ 8-9"
  const REF = /\b(?:paragraphs?|paras?\.?)\s*(\d{1,4})(?:\s*(?:-|–|through|thru|to|and)\s*(\d{1,4}))?|¶+\s*(\d{1,4})(?:\s*(?:-|–|through|to|and)\s*(\d{1,4}))?/gi;
  function refsIn(text) {
    const out = [];
    String(text || "").replace(REF, (m, a, b, c, d) => {
      const lo = Number(a || c), hi = Number(b || d || lo);
      if (hi >= lo && hi - lo < 200) for (let n = lo; n <= hi; n++) out.push(n);
      return m;
    });
    return [...new Set(out)];
  }

  /**
   * What filing the draft would change in the case: { facts: [...], counts: [...], flags: [...], summary }.
   * facts: { index, from, to, action: "renumber" | "reword" | "dropped" }; counts: { index?, title, action:
   * "renumber" | "add" | "dropped", range }; flags: { where, index, label, numbers, why } for text that cites a
   * paragraph that moved, changed or went away, and for answers given to wording that changed.
   */
  function impact(caseData, draft) {
    const ch = changes(draft);
    const now = numbered(draft);
    const touched = new Set([...ch.renumbered.map(r => r.from), ...ch.changed.map(c => c.from), ...ch.removed]);
    const changedFrom = new Set(ch.changed.map(c => c.from));
    const baseBy = new Map((draft.base || []).map(p => [p.number, p]));
    const nowByFrom = new Map(now.filter(p => p.from != null).map(p => [p.from, p]));
    const timeline = Array.isArray(caseData && caseData.timeline) ? caseData.timeline : [];
    const counts = Array.isArray(caseData && caseData.counts) ? caseData.counts : [];

    const facts = [];
    timeline.forEach((item, index) => {
      const from = Number(item && item.complaintParagraph);
      if (!(from > 0) || !baseBy.has(from)) return;
      if (!(from in ch.map)) { facts.push({ index, from, to: null, action: "dropped" }); return; }
      const to = ch.map[from];
      const sameWords = squash(item.event || item.description).replace(/\s*#\[[^\]]*\]/g, "") === squash(baseBy.get(from).text);
      if (changedFrom.has(from)) facts.push({ index, from, to, action: "reword", text: nowByFrom.get(from).text, ownWording: !sameWords });
      else if (to !== from) facts.push({ index, from, to, action: "renumber" });
    });

    const countsOut = [];
    const rangeOf = (title) => {
      const nums = now.filter(p => p.section === "count" && squash(p.countLabel) === squash(title)).map(p => p.number);
      return nums.length ? [Math.min(...nums), Math.max(...nums)] : null;
    };
    counts.forEach((c, index) => {
      if (!c || typeof c !== "object") return;
      if (ch.countsDropped.some(t => squash(t) === squash(c.title))) { countsOut.push({ index, title: c.title, action: "dropped" }); return; }
      const r = rangeOf(c.title);
      const old = Array.isArray(c.complaintParagraphs) ? c.complaintParagraphs : null;
      if (r && old && (old[0] !== r[0] || old[1] !== r[1])) countsOut.push({ index, title: c.title, action: "renumber", from: old, range: r });
    });
    ch.countsAdded.forEach(title => {
      if (counts.some(c => c && squash(c.title) === squash(title))) return;
      const body = now.filter(p => p.section === "count" && squash(p.countLabel) === squash(title));
      countsOut.push({ title, action: "add", range: rangeOf(title), text: body.map(p => p.text).join("\n\n") });
    });

    // References to old paragraph numbers, and answers given to wording that changed: flagged, never renumbered
    const flags = [];
    const look = (where, list, labelOf, textOf) => (Array.isArray(list) ? list : []).forEach((item, index) => {
      if (!item || typeof item !== "object") return;
      const hit = refsIn(textOf(item)).filter(n => touched.has(n) && baseBy.has(n));
      if (hit.length) flags.push({ where, index, label: labelOf(item, index), numbers: hit,
        why: hit.map(n => !(n in ch.map) ? `¶ ${n} was dropped` : changedFrom.has(n) ? `¶ ${n} was reworded (now ¶ ${ch.map[n]})` : `¶ ${n} is now ¶ ${ch.map[n]}`).join("; ") });
    });
    // The amended pleading's own cross-references ("restates paragraphs 1 through 5") still use the old numbers
    numbered(draft).forEach(p => {
      if (p.from == null && !refsIn(p.text).length) return;
      const hit = refsIn(p.text).filter(n => baseBy.has(n) && (!(n in ch.map) || ch.map[n] !== n));
      if (hit.length) flags.push({ where: "pleading", index: p.number - 1, label: `Amended ¶ ${p.number}`, numbers: hit,
        why: hit.map(n => !(n in ch.map) ? `cites ¶ ${n}, which was dropped` : `cites ¶ ${n}, now ¶ ${ch.map[n]}`).join("; ") });
    });
    look("timeline", timeline, (t, i) => `Chronology ${i + 1}`, t => `${str(t.event || t.description)} ${str(t.response)}`);
    look("interrogatories", caseData && caseData.interrogatories, (t, i) => `Interrogatory ${i + 1}`, t => `${str(t.question || t.text)} ${str(t.response || t.answer)}`);
    look("documentRequests", caseData && caseData.documentRequests, (t, i) => `Request for production ${i + 1}`, t => `${str(t.request || t.text)} ${str(t.response)}`);
    look("counts", counts, c => `Count: ${str(c.title)}`, c => str(c.answer));
    timeline.forEach((item, index) => {
      const from = Number(item && item.complaintParagraph);
      if (!(from > 0) || !changedFrom.has(from) || !/^answer\b/i.test(str(item.responseSource))) return;
      if (flags.some(f => f.where === "timeline" && f.index === index)) return;
      flags.push({ where: "timeline", index, label: `Chronology ${index + 1}`, numbers: [from], why: `The answer responded to ¶ ${from} before it was reworded` });
    });

    const n = (k, w) => `${k} ${w}${k === 1 ? "" : "s"}`;
    const summary = [
      ch.renumbered.length && `${n(ch.renumbered.length, "paragraph")} renumbered`,
      ch.changed.length && `${n(ch.changed.length, "paragraph")} reworded`,
      ch.added.length && `${n(ch.added.length, "paragraph")} added`,
      ch.removed.length && `${n(ch.removed.length, "paragraph")} dropped`,
      ch.countsAdded.length && `${n(ch.countsAdded.length, "new count")}`,
      ch.countsDropped.length && `${n(ch.countsDropped.length, "dropped count")}`
    ].filter(Boolean).join(", ") || "No changes yet";
    return { changes: ch, facts, counts: countsOut, flags, summary };
  }

  /**
   * Files the draft: moves the case to match and records the amendment. Facts keep their own wording unless
   * it was the paragraph word for word; dropped facts and counts are marked, not deleted. Returns the impact
   * plus { recorded }.
   */
  function file(caseData, draft, { filedOn = "", servedOn = "", by = "us", newCountId, plaintiffSide = "PLAINTIFF" } = {}) {
    const result = impact(caseData, draft);
    const label = `Amended ${draft.label || "Complaint"}`;
    const timeline = caseData.timeline || [];
    result.facts.forEach(f => {
      const item = timeline[f.index];
      if (!item) return;
      item.complaintParagraphBefore = f.from;
      if (f.action === "dropped") { item.complaintParagraph = null; item.amendmentNote = `¶ ${f.from} was dropped from the ${label}`; return; }
      item.complaintParagraph = f.to;
      item.requestSource = `${label}, ¶ ${f.to}`;
      if (f.action === "reword") {
        if (!f.ownWording) item.event = f.text;
        else item.amendmentNote = `¶ ${f.from} was reworded in the ${label} (now ¶ ${f.to}); this fact keeps its own wording`;
      }
    });
    if (!Array.isArray(caseData.counts)) caseData.counts = [];
    result.counts.forEach(c => {
      if (c.action === "add") {
        caseData.counts.push({ id: newCountId ? newCountId() : `cnt-${Date.now().toString(36)}-${caseData.counts.length}`, title: c.title, description: c.text,
          answer: "", servedBy: plaintiffSide, complaintParagraphs: c.range || [], requestSource: label });
        return;
      }
      const count = caseData.counts[c.index];
      if (!count) return;
      if (c.action === "dropped") count.droppedInAmendment = filedOn || true;
      else count.complaintParagraphs = c.range;
    });
    if (!Array.isArray(caseData.amendments)) caseData.amendments = [];
    const recorded = {
      id: `amd-${Date.now().toString(36)}`, label, kind: draft.kind || "complaint", by, filedOn: ISO.test(filedOn) ? filedOn : "",
      servedOn: ISO.test(servedOn) ? servedOn : (ISO.test(filedOn) ? filedOn : ""), summary: result.summary,
      flags: result.flags.map(f => ({ where: f.where, index: f.index, label: f.label, why: f.why, reviewed: false })),
      text: cleanText(draft), responseDone: false
    };
    caseData.amendments.push(recorded);
    caseData.amendmentDraft = null;
    return { ...result, recorded };
  }

  /** Deadline entries for the responses to amended pleadings, for DeadlineRules.list. */
  function deadlineEntries(caseData) {
    const rule = responseRule(caseData);
    return (Array.isArray(caseData && caseData.amendments) ? caseData.amendments : []).filter(a => a && ISO.test(str(a.servedOn))).map(a => {
      const ours = a.by === "them";
      const base = { id: `amended-${a.id}`, type: "response", kind: "amended", servedOn: a.servedOn, method: "", count: 1, done: !!a.responseDone,
        title: ours ? `Our response to their ${a.label.toLowerCase()}` : `Their response to our ${a.label.toLowerCase()}` };
      if (!rule.known) return { ...base, due: "", rule: "", steps: ["The time to respond to an amended pleading isn't on record for this court. Check the rules."] };
      const r = Rules().compute({ servedOn: a.servedOn, days: rule.days, cite: rule.cite, unchecked: true });
      return { ...base, due: r ? r.due : "", rule: rule.cite, steps: (r ? r.steps : []).concat(rule.note ? [`The rule says ${rule.days} days, ${rule.note}.`] : []) };
    });
  }

  /** The paragraphs to start from: the complaint read into numbered paragraphs, or null when it isn't numbered. */
  function fromDocument(doc) {
    const I = Ingest();
    const paras = I.paragraphs(I.docPages(doc));
    return paras.length >= I.MIN_PARAGRAPHS ? paras : null;
  }

  return { RESPONSE, responseRule, start, edit, insert, remove, numbered, changes, cleanText, wordDiff, redlineHtml, refsIn, impact, file, deadlineEntries, fromDocument };
});
