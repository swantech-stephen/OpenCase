// Agent tools for the Exhibit list check (#621): the same check and supplement as the window's buttons.
(function () {
  AgentTools.register({
    name: "check_exhibit_list",
    description: "Checks the exhibits we'll use at a hearing or trial against discovery: for each, where it was disclosed (initial disclosures, responses to their requests for production) and produced (production and Bates range), flagging ones never disclosed or produced, withheld or changed since; and their listed exhibits we never received. Read-only.",
    parameters: { type: "object", properties: { list: { type: "string", enum: ["gaps", "ours", "theirs"], description: "gaps (default when there are many): only our exhibits that need attention. ours: every exhibit we'd use. theirs: their listed exhibits." }, ...ToolRouter.PAGE_ARGS } },
    edits: false,
    guide: "check_exhibit_list says which exhibits we'd use weren't disclosed or produced, and which of theirs we never got.",
    run: async (args = {}) => {
      const c = checkExhibitList();
      const count = (rows) => { const n = {}; rows.forEach(x => { n[x.status] = (n[x.status] || 0) + 1; }); return n; };
      const gapKeys = new Set(c.gaps.map(x => x.key));
      // A short list comes whole, as before. A long one starts with what needs attention; the counts say what else there is.
      const small = c.ours.length + c.theirs.length <= 40;
      const list = ["gaps", "ours", "theirs"].includes(args.list) ? args.list : (small ? "ours" : "gaps");
      const ours = (list === "gaps" ? c.ours.filter(x => gapKeys.has(x.key)) : c.ours).map(x => ({ key: x.key, exhibit: x.trialLabel || x.label, label: x.label, title: x.title.slice(0, 120), status: x.status, disclosed: x.disclosed.map(d => d.text), produced: x.produced, flags: x.flags }));
      const theirs = c.theirs.map(x => ({ exhibit: x.label, description: x.description.slice(0, 120), status: x.status }));
      const opts = { limit: 25, tool: `check_exhibit_list with list: "${list}"` };
      const mine = ToolRouter.page(ours, list === "theirs" ? {} : args, { ...opts, noun: "exhibits" });
      const them = ToolRouter.page(theirs, list === "theirs" ? args : {}, { ...opts, noun: "of their exhibits", tool: 'check_exhibit_list with list: "theirs"' });
      return {
        result: {
          checked: c.source === "trial" ? "trial exhibit list" : "exhibits cited in the chronology and counts",
          counts: { ours: c.ours.length, needAttention: c.gaps.length, byStatus: count(c.ours), theirs: c.theirs.length, theirsNeverReceived: c.missing.length },
          ...(small && !args.list ? {} : { showing: list }),
          ...(list === "theirs" ? {} : { ours: mine.rows, ...(mine.info.more || mine.info.matched != null ? { oursPage: mine.info } : {}) }),
          ...(list === "theirs" || small ? { theirs: them.rows, ...(them.info.more || them.info.matched != null ? { theirsPage: them.info } : {}) } : {})
        },
        step: { text: `Checked ${c.ours.length} exhibits: ${c.gaps.length} need attention; ${c.missing.length} of theirs never received` }
      };
    }
  });
  AgentTools.register({
    name: "draft_exhibit_supplement",
    description: "Drafts a supplemental disclosure and production listing the exhibits check_exhibit_list flagged (or the keys given). It only makes a draft.",
    parameters: { type: "object", properties: { keys: { type: "array", items: { type: "string" }, description: "Exhibit keys from check_exhibit_list (default: every gap)." } } },
    edits: true,
    guide: "draft_exhibit_supplement drafts a supplemental disclosure for exhibits that weren't disclosed or produced; it only makes a draft.",
    run: async (args, ctx) => {
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const out = draftExhibitSupplement(Array.isArray(args.keys) ? args.keys : null);
      if (out.error) return ctx.fail(out.error);
      return { result: { drafted: out.draft && out.draft.title, exhibits: out.count }, step: { text: `Drafted a supplemental disclosure for ${out.count} exhibits` } };
    }
  });
})();
