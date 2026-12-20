// Agent tool for text message screenshots (#1187), the same as Text message screenshots in the menu
(function () {
  AgentTools.register({
    name: "text_screenshots",
    description: "Screenshots of text messages (texts, iMessage, SMS screenshots): find screenshots in the case, read them into a thread of messages (who sent each, date, time, text), list the threads and their messages with which screenshot each came from, and point out where screenshots don't overlap so messages may be missing.",
    parameters: { type: "object", properties: {
      action: { type: "string", enum: ["list", "read", "thread"], description: "list: threads and unread screenshots; read: read screenshots into a new thread; thread: one thread's messages" },
      exhibits: { type: "array", items: { type: "string" }, description: "For read: the screenshot exhibits in order, e.g. [\"Ex. 4\", \"Ex. 5\"]; leave out for all unread screenshots" },
      contact: { type: "string", description: "For read: who the thread is with" },
      thread: { type: "string", description: "For thread: the thread id, e.g. T1" },
      search: { type: "string", description: "For thread: only messages containing these words" } } },
    edits: true,
    guide: "text_screenshots reads screenshots of texts into numbered messages; the person checks and confirms each screenshot before it becomes an exhibit.",
    run: async (args, ctx) => {
      const action = args.action || "list";
      const label = uid => (CaseDocs.exhibits(caseData).find(x => x.uid === uid) || {}).id || "";
      if (action === "read") {
        const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
        const want = (Array.isArray(args.exhibits) ? args.exhibits : []).map(x => String(x).trim().toLowerCase()).filter(Boolean);
        const cand = textShotCandidates();
        const picked = want.length ? want.map(w => cand.find(c => String(c.ex.id).toLowerCase() === w)).filter(Boolean) : cand;
        if (!picked.length) return ctx.fail(want.length ? "Those exhibits aren't unread screenshots." : "No unread screenshots in the case. Add them in Text message screenshots.");
        const r = TextShots.addThread(caseData, { contact: args.contact || "", exhibitUids: picked.map(c => journalExhibitUid(c.ex)) });
        if (r.error) return ctx.fail(r.error);
        for (const s of r.thread.shots) await readTextShot(r.thread.id, s.exhibitUid, { outside: ctx.inPool });
        saveCaseState();
        const conv = TextShots.conversation(r.thread);
        return { result: { thread: r.thread.id, messages: conv.messages.length, gaps: conv.gaps.length, note: "The person checks each screenshot's messages against the picture and confirms them in Text message screenshots before they become an exhibit." },
          step: { text: `Read ${r.thread.shots.length} screenshot${r.thread.shots.length === 1 ? "" : "s"} into ${r.thread.id}` } };
      }
      if (action === "thread") {
        const t = TextShots.find(caseData, args.thread || (TextShots.threads(caseData)[0] || {}).id);
        if (!t) return ctx.fail("No such thread.");
        const conv = TextShots.conversation(t), q = String(args.search || "").toLowerCase().split(/\s+/).filter(Boolean);
        const msgs = conv.messages.filter(m => !q.length || q.every(w => m.text.toLowerCase().includes(w))).slice(0, 300).map(m => ({ ...m, screenshot: label(t.shots[m.shot].exhibitUid) }));
        return { result: { id: t.id, title: conv.title, exhibit: label(t.exhibitUid) || null, unconfirmedScreenshots: conv.unconfirmed, gaps: conv.gaps.map(g => `between ${label(t.shots[g.after].exhibitUid)} and ${label(t.shots[g.before].exhibitUid)}`), messages: msgs } };
      }
      return { result: { threads: TextShots.threads(caseData).map(t => { const c = TextShots.conversation(t); return { id: t.id, contact: t.contact, screenshots: t.shots.map(s => `${label(s.exhibitUid)} (${s.status})`), messages: c.messages.length, gaps: c.gaps.length, exhibit: label(t.exhibitUid) || null }; }),
        unread: textShotCandidates().map(c => c.ex.id) } };
    }
  });
})();
