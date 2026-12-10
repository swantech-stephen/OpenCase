// Summary judgment from the proof chart (issue #173): a numbered statement of undisputed material facts, each
// citing its support, and the argument outline element by element, flagging the elements where summary
// judgment would fail. Pure logic with no DOM: the dialog is open-summary-judgment.js; tests use require().
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SummaryJudgment = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const board = () => (isNode ? require("./case-board") : self.CaseBoard);
  const docs = () => (isNode ? require("./case-documents") : self.CaseDocs);

  const str = v => (v == null ? "" : String(v));
  const TAG = /#\[([^\]]+)\]/g;
  const stripTags = t => str(t).replace(TAG, "").replace(/\s+([.,;:])/g, "$1").replace(/\s{2,}/g, " ").trim();

  /** "Exhibit 3, Pg 2" -> "Ex. 3, Pg 2"; other tags as they are. */
  function shortCite(tag) {
    return str(tag).trim().replace(/^Exhibit\s+/i, "Ex. ");
  }

  /** Citation tags in a text, shortened, in order and without repeats. */
  function citesIn(text) {
    const out = [];
    for (const m of str(text).matchAll(TAG)) {
      const c = shortCite(m[1]);
      if (!out.includes(c)) out.push(c);
    }
    return out;
  }

  // One supporting card as a proposed fact: its text and what it cites
  function factFor(caseData, card, elCardId, admitted) {
    const B = board();
    const b = B.boardOf(caseData);
    const d = B.describe(caseData, card);
    const link = b.links.find(l => !l.proposed && ((l.from === card.id && l.to === elCardId) || (l.to === card.id && l.from === elCardId)));
    if (card.type === "event") {
      const e = (caseData.timeline || []).find(x => x && x.uid === card.key) || {};
      const cites = citesIn(e.event);
      const resp = str(e.response).trim();
      if (str(e.status) === "Admitted") {
        const said = stripTags(resp).replace(/[.\s]+$/, "");
        cites.unshift(!said ? "Admitted in the other side's response" : /^admitted\b/i.test(said) ? said : `Admitted: ${said}`);
      }
      citesIn(resp).forEach(c => { if (!cites.includes(c)) cites.push(c); });
      return { text: stripTags(e.event) || d.title, cites, date: str(e.date) };
    }
    if (card.type === "exhibit") {
      const ex = docs().exhibits(caseData).find(x => x.uid === card.key) || {};
      const pages = link && link.pages && link.pages.length ? `, ${B.pagesText(link.pages)}` : "";
      const what = str(ex.userDescription || ex.description || d.title).trim();
      return { text: what ? `${what.replace(/[.\s]+$/, "")}.` : d.title, cites: [`Ex. ${str(ex.id).replace(/^Exhibit\s+/i, "")}${pages}`] };
    }
    if (card.type === "interrogatory" || card.type === "request") {
      const answer = str(d.detail).trim();
      const kind = card.type === "interrogatory" ? "Interrog." : "Req. for Prod.";
      const num = (d.label.match(/(\d+)\s*$/) || [])[1] || "";
      return { text: answer ? stripTags(answer) : d.title, cites: [`Resp. to ${kind} ${num}`.trim(), ...citesIn(answer)] };
    }
    if (card.type === "note") return null;    // notes are the user's working thoughts, not record evidence
    return { text: d.title, cites: [d.label] };
  }

  /**
   * The facts the proof chart can stand on: one per supporting card, across every claim, without repeats.
   *   [{ id, text, cites: [string], strength: "admitted"|"supported", elements: [{ count, element }] }]
   * Admitted facts come first; facts proving an element something contradicts are left out (that element is
   * disputed, so its facts aren't undisputed).
   */
  function facts(caseData) {
    const B = board();
    const b = B.boardOf(caseData);
    const byCard = new Map();
    (caseData.counts || []).forEach((count, ci) => {
      if (!count) return;
      b.elements.filter(e => e.countKey === count.id).forEach(el => {
        const s = B.elementStatus(caseData, el.id);
        if (s.status === "none" || s.status === "disputed") return;
        const elCard = b.cards.find(c => c.type === "element" && c.key === el.id);
        s.support.forEach(card => {
          const admitted = s.admitted.includes(card);
          let f = byCard.get(card.id);
          if (!f) {
            const base = factFor(caseData, card, elCard && elCard.id, admitted);
            if (!base || !base.text) return;
            f = { id: card.id, text: base.text, cites: base.cites, date: base.date || "", strength: admitted ? "admitted" : "supported", elements: [] };
            byCard.set(card.id, f);
          }
          if (admitted) f.strength = "admitted";
          f.elements.push({ count: `Count ${ci + 1}`, element: str(el.text) });
        });
      });
    });
    const order = { admitted: 0, supported: 1 };
    const when = f => { const t = Date.parse(f.date); return Number.isNaN(t) ? Infinity : t; };
    return [...byCard.values()].sort((a, b) => order[a.strength] - order[b.strength] || when(a) - when(b));
  }

  /**
   * The argument outline: per claim, each element with its status and the numbers of the chosen facts that
   * prove it, and a warning on elements summary judgment can't reach.
   *   [{ label, title, elements: [{ text, status, factNumbers, problem }] }]
   */
  function outline(caseData, chosen) {
    const B = board();
    const b = B.boardOf(caseData);
    const numberOf = new Map((chosen || []).map((f, i) => [f.id, i + 1]));
    return (caseData.counts || []).filter(Boolean).map((count, ci) => ({
      label: `Count ${ci + 1}`,
      title: str(count.title || count.description),
      elements: b.elements.filter(e => e.countKey === count.id).map(el => {
        const s = B.elementStatus(caseData, el.id);
        const factNumbers = s.support.map(c => numberOf.get(c.id)).filter(Boolean).sort((x, y) => x - y);
        let problem = "";
        if (s.status === "disputed") problem = "Disputed: something in the record cuts against this element, so summary judgment would fail on it.";
        else if (s.status === "none") problem = "No proof connected: summary judgment would fail on this element.";
        else if (!factNumbers.length) problem = "None of its facts is in the statement.";
        return { text: str(el.text), status: s.status, factNumbers, problem };
      })
    }));
  }

  /** The exhibits the chosen facts cite, by number, for the appendix: ["Ex. 1, Pg 1", "Ex. 3"]. */
  function appendix(chosen) {
    const out = [];
    (chosen || []).forEach(f => f.cites.filter(c => /^Ex\.\s/.test(c)).forEach(c => { if (!out.includes(c)) out.push(c); }));
    const num = c => Number((c.match(/^Ex\.\s*(\d+)/) || [])[1] || 0);
    return out.sort((a, b) => num(a) - num(b) || a.localeCompare(b));
  }

  return { facts, outline, appendix, citesIn, shortCite, stripTags };
});
