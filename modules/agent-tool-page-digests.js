// Agent tools for page digests (#546), the same as Evidence → Page digests
(function () {
  AgentTools.register({
    name: "page_digests",
    description: "Page digests: how many pages have a short summary, and the pages whose digest mentions some words (to choose pages to read). Digests only point the way; read the page before quoting it. Read only.",
    parameters: { type: "object", properties: { query: { type: "string", description: "Words to look for in the digests" }, ref: { type: "string", description: "One document, such as \"Exhibit 3\"" } } },
    edits: false,
    guide: "page_digests finds pages by their short digests; read_pages before quoting.",
    run: async args => {
      const s = PageDigests.status(caseData);
      const hits = args && args.query ? PageDigests.search(caseData, args.query, { ref: args.ref || "" }).map(h => ({ page: `${h.ref}, Pg ${h.page}`, digest: h.digest })) : [];
      return { result: { ...s, hits, running: !!pageDigestState.running }, step: { text: args && args.query ? `Looked through page digests for "${String(args.query).slice(0, 40)}"` : `Page digests: ${s.done} of ${s.total}` } };
    }
  });
  AgentTools.register({
    name: "write_page_digests",
    description: "Start writing a short digest of every page that doesn't have one yet (runs in the background in the Subagents panel), so documents are faster to look through.",
    parameters: { type: "object", properties: {} },
    edits: false,
    subagents: false,
    guide: "write_page_digests starts writing page digests in the background.",
    run: async (args, ctx) => {
      const s = PageDigests.status(caseData);
      if (!s.left) return { result: { ...s, note: "Every page already has a digest." } };
      buildPageDigests({ outside: !!(ctx && ctx.inPool) }).catch(() => {});
      return { result: { started: true, left: s.left, total: s.total }, step: { text: `Writing digests for ${s.left} page${s.left === 1 ? "" : "s"} in the background` } };
    }
  });
})();
