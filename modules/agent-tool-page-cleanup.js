// Agent tool for Clean up bad scans (#633): the same cleanup as the page viewer's and Poorly read pages' buttons.
(function () {
  AgentTools.register({
    name: "clean_up_pages",
    description: "Cleans up bad scans: turns sideways pages, straightens tilted ones, crops away the scanner bed and raises faint contrast, in this browser, then reads the cleaned page again. Each cleaned copy waits beside the page for the person to use or keep the original, unless accept is true; the original is always kept. Give a document, and pages to limit it; with no document, every poorly read page.",
    parameters: { type: "object", properties: {
      document: { type: "string", description: "The document's name in the case." },
      pages: { type: "array", items: { type: "integer" }, description: "Page numbers; all poorly read pages when left out." },
      reader: { type: "string", enum: ["ocr", "model"], description: "Read the cleaned page with OCR in this browser (default) or the model that can read images." },
      accept: { type: "boolean", description: "Use the cleaned page straight away. Only when the person asked." } } },
    edits: true,
    guide: "clean_up_pages straightens, crops and sharpens bad scans and reads them again; the cleaned copy waits for the person unless accept is true.",
    run: async (args, ctx) => {
      let doc = null;
      if (args.document) { doc = ocrqFindDoc(args.document); if (!doc) return ctx.fail(`No document called ${args.document}. Use list_documents to see the names.`); }
      { const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked); }
      const pages = Array.isArray(args.pages) ? args.pages.map(Number).filter(n => n > 0) : null;
      const reader = args.reader === "model" ? "model" : "ocr";
      let out = [];
      if (doc && pages && pages.length) {
        for (const n of pages) out.push({ label: doc.id || doc.name, page: n, ...(await cleanUpPage(doc, n, { accept: !!args.accept, reader, outside: ctx.inPool })) });
        renderAll?.();
      } else out = await cleanUpPoorPages({ doc, accept: !!args.accept, reader, outside: ctx.inPool });
      const made = out.filter(r => r.suggestion);
      return {
        result: {
          cleaned: made.map(r => ({ document: r.label, page: r.page, steps: r.steps, accepted: !!r.accepted, text: String(r.suggestion.text || "").slice(0, 300) })),
          alreadyClean: out.filter(r => r.clean).map(r => ({ document: r.label, page: r.page })),
          failed: out.filter(r => r.error).map(r => ({ document: r.label, page: r.page, error: r.error }))
        },
        step: { text: `Cleaned up ${made.length} of ${out.length} page${out.length === 1 ? "" : "s"}${args.accept ? "" : "; waiting in Poorly read pages for you to check"}` }
      };
    }
  });
})();
