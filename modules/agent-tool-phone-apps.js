// Agent tool for the companion phone apps' inbox (#1134): what the phones sent, and accepting or dismissing it, the
// same as the Phone apps window's buttons.
(function () {
  AgentTools.register({
    name: "phone_inbox",
    description: "What my phone apps sent (Scanner scans of letters, notices and bills) waiting to be added to the case: list them, " +
      "add one or more as evidence (a scan becomes one cleaned-up PDF), or dismiss them.",
    parameters: {
      type: "object",
      properties: {
        accept: { type: "array", items: { type: "integer" }, description: "Ids of waiting items to add to the case" },
        dismiss: { type: "array", items: { type: "integer" }, description: "Ids of waiting items to drop without adding" }
      }
    },
    edits: true,
    subagents: true,
    guide: "Use phone_inbox to see and add what the user's phone apps (Scanner) sent; add only what the user asks for.",
    run: async (args, ctx) => {
      const accept = (Array.isArray(args.accept) ? args.accept : []).map(Number), dismiss = (Array.isArray(args.dismiss) ? args.dismiss : []).map(Number);
      let box;
      try { box = await fetchCompanionInbox(); } catch (err) { return ctx.fail(err.message); }
      const added = [], errors = [];
      if (accept.length || dismiss.length) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        for (const id of accept) { const out = await acceptCompanionItem(id, { box }); if (out.error) errors.push(`${id}: ${out.error}`); else added.push(...(out.names || [])); }
        if (dismiss.length) await dismissCompanionItems(dismiss);
        box = await fetchCompanionInbox().catch(() => box);
      }
      const waiting = box.items.map(i => ({ id: i.id, app: i.app, kind: i.kind, title: i.title, text: i.text, savedOnPhone: i.at, arrived: i.receivedAt, files: i.files.length }));
      return { result: { waiting, added, errors },
        step: { text: added.length ? `Added from the phone: ${added.join(", ")}` : `${waiting.length} item${waiting.length === 1 ? "" : "s"} waiting from the phone apps` } };
    }
  });
})();
