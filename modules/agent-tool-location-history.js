// Agent tool: location_history (issue #351). Reads the imported location history: visits on a day or in a range,
// and the facts whose Location it disagrees with; 'add_facts' adds chosen visits to the chronology, the same as
// ticking them when importing. Importing a file is the person's job (Evidence → Import location history).
AgentTools.register({
  name: "location_history",
  description: "Imported location history (Google Timeline/Takeout, GPX, KML). 'visits' lists the visits between from and to (YYYY-MM-DD), optionally matching a place; 'conflicts' lists chronology facts whose Location the history disagrees with; 'add_facts' adds visits (by their 'key' from 'visits') to the chronology citing the export's page for that day. The history shows where a phone was, not who held it.",
  parameters: {
    type: "object",
    properties: {
      action: { type: "string", enum: ["visits", "conflicts", "add_facts"] },
      from: { type: "string" }, to: { type: "string" }, place: { type: "string" },
      keys: { type: "array", items: { type: "string" }, description: "Visit keys to add as facts (add_facts)" }
    },
    required: ["action"]
  },
  edits: true,
  subagents: true,
  guide: "location_history lists imported location-history visits, finds facts it contradicts, and can add visits as facts.",
  run: async (args, ctx) => {
    const all = LocationHistory.all(caseData);
    if (!all.length) return ctx.fail("No location history has been imported. The person can add one with Evidence → Import location history.");
    const keyOf = v => `${v.start}|${v.lat}|${v.lon}`;
    if (args.action === "conflicts") {
      const c = LocationHistory.conflicts(caseData);
      return { result: { conflicts: c.map(x => ({ fact: x.fact, problem: x.text, source: `${x.nearest.exhibit}${x.nearest.page ? `, Pg ${x.nearest.page}` : ""}` })), note: LocationHistory.NOTE }, step: `Checked the chronology against location history: ${c.length} disagree` };
    }
    if (args.action === "visits") {
      const list = LocationHistory.inRange(all, { from: args.from, to: args.to, search: args.place }).slice(0, 200);
      return { result: { visits: list.map(v => ({ key: keyOf(v), day: LocationHistory.dayOf(v.start), time: LocationHistory.spanOf(v), place: LocationHistory.placeOf(v), source: `${v.exhibit}${v.page ? `, Pg ${v.page}` : ""}` })), note: LocationHistory.NOTE }, step: `Read ${list.length} location history visit${list.length === 1 ? "" : "s"}` };
    }
    const keys = new Set(args.keys || []);
    const picked = all.filter(v => keys.has(keyOf(v)));
    if (!picked.length) return ctx.fail("None of those keys match an imported visit. Use action 'visits' to get the keys.");
    { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
    for (const v of picked) caseData.timeline.push(LocationHistory.toFact(v, v.exhibit));
    saveCaseState();
    renderAll();
    return { result: { added: picked.length }, step: `Added ${picked.length} location history visit${picked.length === 1 ? "" : "s"} to the chronology` };
  }
});
