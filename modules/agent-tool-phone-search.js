// Agent tool: search_phone. What Evidence → Search a phone does (open-phone-search.js): opens the window where the
// person picks the iPhone backup or connected Android phone, and once a search has run, reports what the
// subagents suggested. Adding to the case stays with the person (they tick what to keep), unless they tell the
// agent to add the suggestions marked strong.
(function () {
  AgentTools.register({
    name: "search_phone",
    description: "Search a phone (an iPhone backup on this computer, or an Android phone plugged in by USB) for texts and photos about the case. " +
      "action 'open' opens the window so the user can pick the phone and what to search; 'results' lists what the last search suggested; " +
      "'add_strong' adds the suggestions marked strong as exhibits (only when the user says so).",
    parameters: { type: "object", properties: { action: { type: "string", enum: ["open", "results", "add_strong"] } }, required: ["action"] },
    edits: true,
    subagents: false,
    guide: "To find evidence on the user's phone, search_phone with action 'open' (the user picks the phone); later 'results' to see what was suggested.",
    run: async (args, ctx) => {
      const s = window.phoneSearch;
      if (args.action === "open") {
        openPhoneSearch();
        return { result: { opened: true, note: "The user picks the phone and what to search; suggestions show in the Search a phone panel." }, step: { text: "Opened Search a phone" } };
      }
      if (!s) return ctx.fail("No phone has been searched yet. Use action 'open' first.");
      if (args.action === "results") {
        return {
          result: {
            source: s.source.name, running: s.running, done: s.done, of: s.jobs,
            messages: s.suggestions.map(x => ({ conversation: x.title, messages: `${x.from}-${x.to}`, strength: x.strength, reason: x.reason })),
            photos: s.photos.map(x => ({ name: x.name, taken: x.at, strength: x.strength, reason: x.reason }))
          },
          step: { text: `Read the phone search: ${s.suggestions.length} message runs, ${s.photos.length} photos` }
        };
      }
      if (s.running) return ctx.fail("The phone search is still running.");
      const strong = [...s.suggestions, ...s.photos].filter(x => x.strength === "strong");
      if (!strong.length) return ctx.fail("No suggestion is marked strong.");
      const blocked = ctx.claimEdit(); if (blocked && (blocked.error || typeof blocked === "string")) return ctx.fail(blocked.error || blocked);
      strong.forEach(x => { x.checked = true; });
      const added = await addPhoneSearchPicks({ only: strong });
      return { result: { added: added.map(e => e.id) }, step: { text: `Added ${added.length} item${added.length === 1 ? "" : "s"} from the phone` } };
    }
  });
})();
