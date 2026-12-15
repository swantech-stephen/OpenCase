// Agent tool: atomize_testimony. Turns a Testimony entry in the chronology (a person's account, told at length)
// into atomic facts: one sentence, one fact, that the other side can admit or deny. The same functions as the
// entry's "Split into atomic facts" button and its Add buttons.
AgentTools.register({
  name: "atomize_testimony",
  description: "Splits testimony in the chronology into atomic facts for requests for admission: drafted the way a trial lawyer does (one sentence, one thing, definite, names not pronouns, no guesses or feelings), then reviewed and tightened, taken only from the account's own words. It also returns questions to ask the person for details that would make the facts harder to deny. fact: the entry's number in the chronology (from read_case_items, section timeline; testimony entries are marked [Testimony]); or all: true for every testimony entry not yet split. The facts are suggested under the entry for the person to add; accept: true adds them right away (only when the user asked you to add them).",
  parameters: { type: "object", properties: {
    fact: { type: "integer", description: "The testimony entry's number in the chronology (1-based)" },
    all: { type: "boolean", description: "Every testimony entry with no atomic facts yet" },
    accept: { type: "boolean", description: "Add the facts to the chronology instead of leaving them as suggestions" }
  } },
  edits: true,
  guide: "To turn a person's account into atomic admissions: atomize_testimony on the Testimony entry (or all: true). The facts wait under the entry unless accept is true.",
  run: async (args, ctx) => {
    const list = ctx.caseData.timeline || [];
    let targets = [];
    if (args.all) targets = list.map((t, i) => i).filter(i => FactKind.isTestimony(list[i]) && !FactKind.madeFrom(ctx.caseData, list[i]) && !FactKind.pending(list[i]).length);
    else if (Number.isInteger(args.fact) && list[args.fact - 1]) targets = [args.fact - 1];
    else return ctx.fail("Give fact (the testimony entry's number) or all: true.");
    if (!targets.length) return ctx.fail(args.all ? "No testimony entries are waiting to be split." : "No such entry.");
    const notTestimony = targets.filter(i => !FactKind.isTestimony(list[i]));
    if (notTestimony.length) return ctx.fail(`Fact ${notTestimony[0] + 1} isn't a Testimony entry. Testimony entries are marked [Testimony] in the chronology.`);
    { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
    // The entries are found again by id after each split, since adding facts moves the ones below
    const tids = targets.map(i => FactKind.setKind(list[i], "testimony") && list[i].tid);
    const out = [];
    let suggested = 0, added = 0;
    for (const tid of tids) {
      const index = () => (ctx.caseData.timeline || []).findIndex(t => t && t.tid === tid);
      const r = await atomizeTestimony(index(), { outside: ctx.inPool });
      if (r.error) { out.push({ fact: index() + 1, error: r.error }); continue; }
      suggested += r.suggested;
      const row = { fact: index() + 1, suggested: r.suggested, facts: r.facts.map(f => ({ date: f.date, fact: f.event, ...(f.notes ? { check: f.notes } : {}) })), ...(r.gaps && r.gaps.length ? { askThePerson: r.gaps } : {}) };
      if (args.accept && r.suggested) { const a = acceptAtomicFacts(index()); if (!a.error) { added += a.added; row.added = a.added; } }
      out.push(row);
    }
    if (!suggested) return { result: { results: out, note: "No new atomic facts were found." }, step: "Split testimony: nothing new found" };
    return { result: { results: out, note: args.accept ? `${added} atomic facts added after their testimony.` : "The facts wait under each testimony entry for the user to add." },
      step: `Split ${tids.length} testimony entr${tids.length === 1 ? "y" : "ies"} into ${suggested} atomic fact${suggested === 1 ? "" : "s"}${args.accept ? `, ${added} added` : ", shown under it for review"}` };
  }
});
