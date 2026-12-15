// Agent tools for Evidence → Find personal info (open-pii-scan.js, pii-redact.js): find_personal_info lists what
// the scan finds (read-only, so Ask mode has it too); redact_personal_info blacks out what the user agreed to,
// with the same function the dialog's "Black out ticked" button calls.
(function () {
  const listOf = pages => pages.slice(0, 60).map(p => ({
    document: p.docLabel, page: p.page + 1, canRedact: p.hasImage, alreadyRedacted: p.redacted,
    found: p.hits.map(h => ({ kind: h.label, text: h.text, ruleKeeps: h.kind === "term" ? h.keep : `${h.keep}: ${PiiScan.masked(h)}` }))
  }));

  AgentTools.register({
    name: "find_personal_info",
    edits: false,
    description: "The personal-info scan: Social Security and taxpayer numbers, birth dates, financial account and card numbers, " +
      "and any names or words listed (a minor child's name), found in the text of the case's documents, page by page.",
    parameters: { type: "object", properties: {
      terms: { type: "array", items: { type: "string" }, description: "Extra names or words to look for this time (not saved)." }
    } },
    guide: "Before filing or producing, find_personal_info lists Social Security numbers, birth dates, account numbers and minors' names to black out; ask before redact_personal_info.",
    run: async (args) => {
      const terms = [...piiTerms(), ...(Array.isArray(args.terms) ? args.terms : [])];
      const pages = findPersonalInfo({ terms });
      return { result: {
        pages: pages.length, found: pages.reduce((n, p) => n + p.hits.length, 0), list: listOf(pages),
        note: "Pattern matching only: the user should read each one. Court privacy rules (e.g. Fed. R. Civ. P. 5.2) allow only the last four digits, the birth year and a minor's initials."
      } };
    }
  });

  AgentTools.register({
    name: "redact_personal_info",
    edits: true,
    subagents: false,
    description: "Blacks out personal info found by find_personal_info with Redact boxes on the page images (OCR finds where each one is). " +
      "Give the document and page, and optionally which texts; with neither, every hit is blacked out.",
    parameters: { type: "object", properties: {
      items: { type: "array", description: "What to black out.", items: { type: "object", properties: {
        document: { type: "string", description: "The document as find_personal_info names it, e.g. \"Exhibit 3\"." },
        page: { type: "integer", description: "Page number, from 1." },
        texts: { type: "array", items: { type: "string" }, description: "Only these found texts on the page; leave out for all." }
      }, required: ["document", "page"] } },
      all: { type: "boolean", description: "Black out every hit in the case." },
      terms: { type: "array", items: { type: "string" }, description: "Names or words to add to the saved list before redacting." }
    } },
    guide: "redact_personal_info only after the user agrees; then tell them to check each page.",
    run: async (args, ctx) => {
      const blocked = ctx.claimEdit();
      if (blocked) return ctx.fail(blocked);
      if (Array.isArray(args.terms) && args.terms.length) setPiiTerms([...piiTerms(), ...args.terms]);
      const pages = findPersonalInfo();
      const norm = s => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
      let chosen;
      if (args.all) chosen = pages;
      else {
        chosen = (Array.isArray(args.items) ? args.items : []).map(it => {
          const p = pages.find(x => norm(x.docLabel) === norm(it.document) && x.page + 1 === Number(it.page));
          if (!p) return null;
          const want = Array.isArray(it.texts) && it.texts.length ? it.texts.map(norm) : null;
          return { ...p, hits: want ? p.hits.filter(h => want.includes(norm(h.text))) : p.hits };
        }).filter(p => p && p.hits.length);
      }
      if (!chosen.length) return ctx.fail("Nothing matched. Call find_personal_info and use its document names and page numbers.");
      const res = await redactPersonalInfo(chosen);
      return {
        result: { redactions: res.boxes, pages: res.pages, couldNotPlace: res.missed.slice(0, 20), note: "Ask the user to check each page in the viewer before filing or producing." },
        step: `Blacked out ${res.boxes} item${res.boxes === 1 ? "" : "s"} of personal info on ${res.pages} page${res.pages === 1 ? "" : "s"}`
      };
    }
  });
})();
