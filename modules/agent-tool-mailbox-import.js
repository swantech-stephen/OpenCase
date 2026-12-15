// Agent tool: import_mailbox. What Evidence → Import a mailbox does (open-mailbox-import.js): opens the window where
// the person picks the mbox file or folder of .eml files (the agent can't pick files), and once a search has run,
// reports what was suggested. Adding stays with the person (they tick what to keep), unless they tell the agent to
// add the suggestions marked strong.
(function () {
  AgentTools.register({
    name: "import_mailbox",
    description: "Import email from a mailbox file (Gmail Takeout or Thunderbird mbox) or a folder of .eml files. " +
      "action 'open' opens the window so the user can pick the file and the conversations to look through; 'results' lists what the last search suggested; " +
      "'add_strong' adds the emails marked strong as exhibits (only when the user says so).",
    parameters: { type: "object", properties: { action: { type: "string", enum: ["open", "results", "add_strong"] } }, required: ["action"] },
    edits: true,
    subagents: false,
    guide: "To bring in the user's email, import_mailbox with action 'open' (the user picks the file); later 'results' to see what was suggested.",
    run: async (args, ctx) => {
      const s = window.mailboxImport;
      if (args.action === "open") {
        openMailboxImport();
        return { result: { opened: true, note: "The user picks the mailbox and the conversations; suggestions show in the Import a mailbox panel." }, step: { text: "Opened Import a mailbox" } };
      }
      if (!s) return ctx.fail("No mailbox has been read yet. Use action 'open' first.");
      if (args.action === "results") {
        return {
          result: {
            emails: s.emails.length, conversations: s.convs.length, reading: s.reading, running: s.running, done: s.done, of: s.jobs,
            suggestions: s.suggestions.map(x => ({ date: x.e.date, from: x.e.from, to: x.e.to, subject: x.e.subject, strength: x.strength, reason: x.reason, may_be_privileged: x.privilege || undefined, ticked: x.checked }))
          },
          step: { text: `Read the mailbox search: ${s.suggestions.length} emails suggested` }
        };
      }
      if (s.running || s.reading) return ctx.fail("The mailbox search is still running.");
      const strong = s.suggestions.filter(x => x.strength === "strong");
      if (!strong.length) return ctx.fail("No suggestion is marked strong.");
      const blocked = ctx.claimEdit(); if (blocked && (blocked.error || typeof blocked === "string")) return ctx.fail(blocked.error || blocked);
      strong.forEach(x => { x.checked = true; });
      const added = await addMailboxPicks({ only: strong });
      return { result: { added: added.map(e => e.id) }, step: { text: `Added ${added.length} email${added.length === 1 ? "" : "s"}` } };
    }
  });
})();
