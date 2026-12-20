// Agent tool for the companion phone apps' inbox (#1134): what the phones sent, and accepting or dismissing it, the
// same as the Phone apps window's buttons.
(function () {
  AgentTools.register({
    name: "phone_inbox",
    description: "What my phone apps sent (Scanner scans of letters, notices and bills; screenshots, links and texts shared to SuperSuit; " +
      "Quick log taps; recordings; mail that came or was sent, with the envelope or receipt; receipts and bills paid; drives logged for mileage; parenting-time exchanges) waiting to be added to the case: list them, " +
      "add one or more (a scan becomes one cleaned-up PDF, a Quick log tap an incident journal entry, mail a service log entry with the " +
      "response deadline it starts, a receipt a line in Payments, a drive a trip in the vehicle log, an exchange an entry in the parenting time log), or dismiss them.",
    parameters: {
      type: "object",
      properties: {
        accept: { type: "array", items: { type: "integer" }, description: "Ids of waiting items to add to the case" },
        dismiss: { type: "array", items: { type: "integer" }, description: "Ids of waiting items to drop without adding" }
      }
    },
    edits: true,
    subagents: true,
    guide: "Use phone_inbox to see and add what the user's phone apps (Scanner, Share to SuperSuit, Quick log, Recorder, Mail and service, Receipts, Mileage) sent; add only what the user asks for.",
    run: async (args, ctx) => {
      const accept = (Array.isArray(args.accept) ? args.accept : []).map(Number), dismiss = (Array.isArray(args.dismiss) ? args.dismiss : []).map(Number);
      let box;
      try { box = await fetchCompanionInbox(); } catch (err) { return ctx.fail(err.message); }
      const added = [], errors = [], deadlines = [];
      if (accept.length || dismiss.length) {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        for (const id of accept) { const out = await acceptCompanionItem(id, { box }); if (out.error) errors.push(`${id}: ${out.error}`); else { added.push(...(out.names || [])); if (out.deadline) deadlines.push(out.deadline); } }
        if (dismiss.length) await dismissCompanionItems(dismiss);
        box = await fetchCompanionInbox().catch(() => box);
      }
      const waiting = box.items.map(i => ({ id: i.id, app: i.app, kind: i.kind, title: i.title, text: i.text, ...(i.kind === "mail" ? { mail: CompanionApps.mailLine(i) } : {}), ...(i.kind === "receipt" ? { receipt: CompanionApps.receiptLine(i) } : {}), ...(i.kind === "trip" ? { trip: CompanionApps.tripLine(i) } : {}), savedOnPhone: i.at, arrived: i.receivedAt, files: i.files.length }));
      // A deadline a served paper starts is a suggestion: the user adds it to the calendar (Phone apps asks them)
      return { result: { waiting, added, errors, ...(deadlines.length ? { deadlinesToSuggest: deadlines.map(d => ({ what: d.what, due: d.due, howCounted: d.steps })) } : {}) },
        step: { text: added.length ? `Added from the phone: ${added.join(", ")}` : `${waiting.length} item${waiting.length === 1 ? "" : "s"} waiting from the phone apps` } };
    }
  });

  AgentTools.register({
    name: "quick_log_buttons",
    description: "The buttons on my Quick log phone app (one tap logs something that keeps happening: a missed custody exchange, no heat, " +
      "noise at night, a late payment): see them, or set new ones; every phone with Quick log picks them up.",
    parameters: {
      type: "object",
      properties: { buttons: { type: "array", items: { type: "string" }, description: "The new buttons, up to 12, each a short line in the user's words. Leave out to only see them." } }
    },
    edits: true,
    subagents: true,
    guide: "Use quick_log_buttons to set the Quick log phone app's one-tap buttons to the things that keep happening in this case, in the user's words.",
    run: async (args, ctx) => {
      if (!Array.isArray(args.buttons)) return { result: { buttons: quickLogButtons() }, step: { text: "Read the Quick log buttons" } };
      const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
      const out = await setQuickLogButtons(args.buttons);
      if (out.error) return ctx.fail(out.error);
      return { result: { buttons: out.buttons }, step: { text: `Quick log buttons: ${out.buttons.join(" · ")}` } };
    }
  });
})();
