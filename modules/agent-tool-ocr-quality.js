// Agent tools for Poorly read pages (#616): the same list and re-read as the window's buttons.
(function () {
  AgentTools.register({
    name: "find_poorly_read_pages",
    description: "Lists scanned pages whose OCR text looks garbled or missing (bad scans, handwriting, faint copies), worst first, with a score out of 100 and why. Optionally for one document. Read-only.",
    parameters: { type: "object", properties: { document: { type: "string", description: "Only this document (its name in the case)." } } },
    edits: false,
    guide: "find_poorly_read_pages lists scanned pages with garbled text; reread_pages has a model that can read images copy them again.",
    run: async (args, ctx) => {
      let doc = null;
      if (args.document) { doc = ocrqFindDoc(args.document); if (!doc) return ctx.fail(`No document called ${args.document}. Use list_documents to see the names.`); }
      const list = OcrQuality.poorPages(caseData, { doc });
      return {
        result: { pages: list.slice(0, 100).map(r => ({ document: r.label, page: r.page, score: r.score, reasons: r.reasons, waitingSuggestion: !!r.suggestion, text: r.text.slice(0, 200) })), total: list.length },
        step: { text: `Found ${list.length} poorly read page${list.length === 1 ? "" : "s"}` }
      };
    }
  });
  AgentTools.register({
    name: "reread_pages",
    description: "Has a model that can read images copy poorly read scanned pages again, word for word. Each new reading waits beside the page for the person to use or keep the old text, unless accept is true. Give a document, and pages to limit it; with no document, every poorly read page.",
    parameters: { type: "object", properties: {
      document: { type: "string", description: "The document's name in the case." },
      pages: { type: "array", items: { type: "integer" }, description: "Page numbers; all poorly read pages when left out." },
      accept: { type: "boolean", description: "Replace the text straight away. Only when the person asked." } } },
    edits: true,
    guide: "reread_pages re-reads scanned pages with a vision model; the new text waits for the person unless accept is true.",
    run: async (args, ctx) => {
      let doc = null;
      if (args.document) { doc = ocrqFindDoc(args.document); if (!doc) return ctx.fail(`No document called ${args.document}. Use list_documents to see the names.`); }
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const pages = Array.isArray(args.pages) ? args.pages.map(Number).filter(n => n > 0) : null;
      let out;
      if (doc && pages && pages.length) out = await Promise.all(pages.map(n => rereadPage(doc, n, { accept: !!args.accept, outside: ctx.inPool }).then(r => ({ label: doc.id || doc.name, page: n, ...r }))));
      else out = await rereadPoorPages({ doc, accept: !!args.accept, outside: ctx.inPool });
      renderAll?.();
      const ok = out.filter(r => !r.error);
      return {
        result: { reread: ok.map(r => ({ document: r.label, page: r.page, accepted: !!r.accepted, text: r.suggestion.text.slice(0, 300) })), failed: out.filter(r => r.error).map(r => ({ document: r.label, page: r.page, error: r.error })) },
        step: { text: `Re-read ${ok.length} of ${out.length} page${out.length === 1 ? "" : "s"}${args.accept ? "" : "; waiting in Poorly read pages for you to choose"}` }
      };
    }
  });
})();
