// Agent tool for Calendar on my phone (#1152), the same as that window's buttons.
(function () {
  AgentTools.register({
    name: "calendar_on_phone",
    description: "Put the case's deadlines and court dates in the person's phone calendar (iPhone, Android, Outlook) with a link it subscribes to once, so new dates show up by themselves. Shows the link if there is one, makes one, makes a new one (ending the old), or turns it off.",
    parameters: { type: "object", properties: { action: { type: "string", enum: ["show", "make", "new", "off"], description: "show (default): the link if there is one; make: one if there is none; new: replace it; off: turn it off" } } },
    edits: true,
    subagents: false,
    guide: "calendar_on_phone gives a calendar link the phone subscribes to, so deadlines stay current there.",
    run: async (args, ctx) => {
      const action = args.action || "show";
      let link = await calendarFeed();
      if (link.error) return ctx.fail(link.error);
      if (action === "new" || action === "off" || (action === "make" && !link.on)) {
        { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
        link = await calendarFeed(action === "off" ? "DELETE" : "POST");
        if (link.error) return ctx.fail(link.error);
      }
      openCalendarFeed();
      if (!link.on) return { result: { on: false, note: action === "off" ? "The calendar link is off." : "No calendar link yet; use action make." }, step: { text: "Calendar on my phone: off" } };
      return { result: { on: true, link: link.webcal, last_checked: link.lastUsed, reachable_from_phone: link.reachable, refreshes_away_from_home: link.public,
        how: "iPhone: scan the QR code in the window and tap Subscribe. Android: a calendar sync app such as ICSx⁵ subscribes to the link." },
        step: { text: "Calendar on my phone: link ready" } };
    }
  });
})();
