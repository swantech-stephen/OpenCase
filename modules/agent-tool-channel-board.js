// Agent tool: channel_board (#1305). The same board the Channel board window keeps: public posts, the price list and
// opening hours that public channels (a farm stand counter, a waiting room) play.
AgentTools.register({
  name: "channel_board",
  description: "The channel board: what's shown on a public screen such as a farm stand counter or a waiting room TV. Reads the board, adds or removes a post (announcement, special, fresh today, about us, tip), sets a price or marks an item sold out, and sets opening hours. suggest: true has the AI pick the person's own photos for backgrounds and draft Fresh today posts from the farm log.",
  parameters: {
    type: "object",
    properties: {
      add_post: { type: "object", description: "A post to add", properties: {
        kind: { type: "string", enum: ChannelBoard.KINDS.map(k => k.id) },
        title: { type: "string", description: "A short title, e.g. \"Eggs are back Saturday\"" },
        text: { type: "string", description: "One or two short lines" },
        from: { type: "string", description: "First day it plays, YYYY-MM-DD (leave out for now)" },
        until: { type: "string", description: "Last day it plays, YYYY-MM-DD (leave out to keep it up)" },
        channels: { type: "array", items: { type: "string", enum: ChannelBoard.CHANNELS.map(c => c.id) } }
      } },
      remove_post: { type: "string", description: "The id of a post to remove, e.g. BP3" },
      set_price: { type: "object", description: "Add an item or change its price", properties: {
        item: { type: "string" }, price: { type: "string", description: "Dollars, e.g. \"4.50\"" }, unit: { type: "string", description: "dozen, lb, each…" }, note: { type: "string" }
      }, required: ["item", "price"] },
      sold_out: { type: "object", description: "Mark an item sold out or back", properties: { item: { type: "string" }, sold_out: { type: "boolean" } }, required: ["item"] },
      remove_price: { type: "string", description: "The id of a price list item to remove, e.g. BR2" },
      suggest: { type: "boolean", description: "Look through the person's pictures and today's farm log and put what suits a public screen on the board (background photos, Fresh today posts)" },
      set_link: { type: "object", description: "The Scan card: a web address shown as a QR code people scan from the screen (a way to pay, a website). Leave url empty to take it off", properties: { url: { type: "string" }, label: { type: "string", description: "What it says, e.g. \"Scan to pay\"" } }, required: ["url"] },
      set_hours: { type: "object", description: "A weekday's hours; leave open and close out to close that day", properties: {
        day: { type: "string", enum: ChannelBoard.DAYS }, open: { type: "string", description: "HH:MM, 24-hour" }, close: { type: "string", description: "HH:MM, 24-hour" }
      }, required: ["day"] }
    }
  },
  edits: true,
  subagents: true,
  guide: "channel_board reads the public screen's board; add_post: {kind, title, text, from, until}, set_price: {item, price, unit}, sold_out: {item, sold_out}, set_hours: {day, open, close}, set_link: {url, label} (a QR code to scan), remove_post / remove_price: id.",
  run: async (args = {}, ctx) => {
    const changing = args.suggest || args.add_post || args.remove_post || args.set_price || args.sold_out || args.remove_price || args.set_hours || args.set_link;
    if (changing) {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
    }
    const done = step => { saveCaseState(); return step; };
    if (args.suggest) {
      const r = await fillChannelBoard({ outside: ctx.inPool });
      return { result: r, step: `Channel board: looked at ${r.looked} picture${r.looked === 1 ? "" : "s"}, ${r.photos} photo${r.photos === 1 ? "" : "s"} and ${r.drafts} post${r.drafts === 1 ? "" : "s"} ${r.waiting ? "suggested" : "added"}` };
    }
    if (args.add_post) {
      const r = ChannelBoard.as("agent", () => ChannelBoard.addPost(caseData, args.add_post));
      if (r.error) return ctx.fail(r.error);
      return { result: { added: { ...r.post, image: undefined } }, step: done(`Posted "${r.post.title || r.post.text}" on the channel board`) };
    }
    if (args.remove_post) {
      const r = ChannelBoard.as("agent", () => ChannelBoard.removePost(caseData, args.remove_post));
      if (r.error) return ctx.fail(r.error);
      return { result: { removed: args.remove_post }, step: done("Removed a post from the channel board") };
    }
    if (args.set_price) {
      const r = ChannelBoard.as("agent", () => ChannelBoard.addPrice(caseData, args.set_price));
      if (r.error) return ctx.fail(r.error);
      return { result: { price: r.price }, step: done(`${r.price.item}: ${ChannelBoard.priceText(r.price)}`) };
    }
    if (args.sold_out) {
      const r = ChannelBoard.as("agent", () => ChannelBoard.editPrice(caseData, args.sold_out.item, { soldOut: args.sold_out.sold_out !== false }));
      if (r.error) return ctx.fail(r.error);
      return { result: { price: r.price }, step: done(`${r.price.item}: ${r.price.soldOut ? "sold out" : "back on the list"}`) };
    }
    if (args.remove_price) {
      const r = ChannelBoard.as("agent", () => ChannelBoard.removePrice(caseData, args.remove_price));
      if (r.error) return ctx.fail(r.error);
      return { result: { removed: args.remove_price }, step: done("Removed an item from the price list") };
    }
    if (args.set_link) {
      const r = await setChannelBoardLink(args.set_link.url, args.set_link.label, { by: "agent" });
      if (r.error) return ctx.fail(r.error);
      return { result: r.removed ? { removed: "scan card" } : { scan_card: { url: r.link.url, label: r.link.label } }, step: done(r.removed ? "Took the Scan card off the channel board" : `Scan card: ${r.link.label} → ${r.link.url}`) };
    }
    if (args.set_hours) {
      const day = ChannelBoard.DAYS.findIndex(d => d.toLowerCase() === String(args.set_hours.day || "").toLowerCase());
      const r = ChannelBoard.as("agent", () => ChannelBoard.setHours(caseData, day, args.set_hours.open || "", args.set_hours.close || ""));
      if (r.error) return ctx.fail(r.error);
      return { result: { hours: ChannelBoard.hoursLines(caseData) }, step: done(`${ChannelBoard.DAYS[day]}: ${r.closed ? "closed" : `${args.set_hours.open} to ${args.set_hours.close}`}`) };
    }
    return { result: ChannelBoard.forAgent(caseData), step: "Read the channel board" };
  }
});
