// Jury instructions and verdict form (issue #181): proposed instructions for each claim, element by element, with a
// slot for the pattern-instruction citation, and a verdict form with a question per claim and the damages
// categories from the damages table. Pure logic shared by the browser and the tests; the drafts are made in
// open-jury-instructions.js.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.JuryInstructions = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const board = () => (isNode ? require("./case-board") : self.CaseBoard);
  const damages = () => (isNode ? require("./damages") : self.Damages);
  const str = v => (v == null ? "" : String(v));
  const clean = t => str(t).replace(/\s*#\[[^\]]*\]/g, "").replace(/\s+([.,;:])/g, "$1").trim();

  /** Who brings a count: "PLAINTIFF" or "DEFENDANT" (a counterclaim) */
  const sideOf = count => (str(count.servedBy).toUpperCase() === "DEFENDANT" ? "DEFENDANT" : "PLAINTIFF");

  /**
   * One proposed instruction per claim:
   *   [{ number, label, title, side, elements: [text], hasElements }]
   * A claim with no elements on the case board gets hasElements false, so the draft leaves a slot for them.
   */
  function claims(caseData) {
    const b = board().boardOf(caseData);
    return (caseData.counts || []).filter(Boolean).map((count, i) => {
      const elements = b.elements.filter(e => e.countKey === count.id).map(e => clean(e.text)).filter(Boolean);
      return { number: i + 1, label: `Count ${i + 1}`, title: clean(count.title) || clean(count.description).slice(0, 80) || `Count ${i + 1}`, side: sideOf(count), elements, hasElements: elements.length > 0 };
    });
  }

  /** The verdict form's questions: one per claim, then the damages categories (from the damages table) */
  function verdict(caseData) {
    const D = damages();
    const t = D.totals(caseData);
    return {
      questions: claims(caseData).map(c => ({ number: c.number, label: c.label, title: c.title, side: c.side })),
      damages: t.byCategory.length ? t.byCategory.map(c => c.category) : ["Damages"]
    };
  }

  return { claims, verdict, sideOf, clean };
});
