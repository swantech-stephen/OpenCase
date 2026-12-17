// Agent tool for Where a fact is used (#634): which drafts repeat a fact, and which drafts repeat facts that changed.
(function () {
  AgentTools.register({
    name: "fact_usage",
    description: "Shows which drafts and paragraphs repeat a chronology fact (what would change if this fact is wrong?), or, with no fact, every draft that repeats a fact corrected since it was written.",
    parameters: { type: "object", properties: { fact: { type: "string", description: "Words from the fact, or its number in the chronology (1 is the first)" } } },
    edits: false,
    guide: "fact_usage lists the drafts that repeat a chronology fact, or the drafts with facts that changed since.",
    run: async args => {
      const list = caseData.timeline || [];
      if (!args.fact) {
        const stale = (caseData.drafts || []).map(d => ({ draft: d.title, changed: FactUsage.changed(caseData, d) })).filter(x => x.changed.length);
        return { result: { draftsWithChangedFacts: stale.map(x => ({ draft: x.draft, facts: x.changed.map(c => ({ was: FactUsage.core(c.before.event), now: c.after ? FactUsage.core(c.after.event) : "deleted", sentence: c.sentence })) })) },
          step: { text: stale.length ? `${stale.length} draft${stale.length === 1 ? " repeats" : "s repeat"} facts that changed` : "No draft repeats a changed fact" } };
      }
      const n = /^\d+$/.test(String(args.fact).trim()) ? Number(args.fact) - 1 : -1;
      const q = String(args.fact).toLowerCase();
      const idx = n >= 0 && n < list.length ? n : list.findIndex(t => t && FactUsage.core(t.event).toLowerCase().includes(q));
      if (idx < 0) return { result: { error: `No fact matches "${args.fact}".` } };
      const uses = FactUsage.draftsFor(caseData, list[idx]);
      return { result: { fact: FactUsage.core(list[idx].event), usedIn: uses.map(u => ({ draft: u.title, paragraphs: u.paragraphs })) },
        step: { text: `That fact is in ${uses.length} draft${uses.length === 1 ? "" : "s"}` } };
    }
  });
})();
