// Agent tool for lease key terms (#1190), the same as My lease in the menu
(function () {
  AgentTools.register({
    name: "lease_terms",
    description: "A renter's or landlord's lease: read its key terms from the lease in the exhibits (landlord, tenant, address, start and end dates, rent and due day, late fee, security deposit, notice to end or not renew, repairs, landlord entry, pets, renewal), each with the lease's quote and page; answer \"what does my lease say about X\" with the quote and page; and, once the person has confirmed the terms, fill Breaking a lease, Security deposit, Tenant repairs, Rent increase and Landlord entry.",
    parameters: { type: "object", properties: {
      action: { type: "string", enum: ["show", "read", "ask", "set", "fill"], description: "show: the kept terms; read: read the lease exhibit; ask: what the lease says about question; set: change a term (before it's confirmed); fill: fill the renter tools from the confirmed terms" },
      exhibit: { type: "string", description: "For read: the lease's exhibit label, like \"Exhibit 3\" (default: the one that looks most like a lease)" },
      question: { type: "string", description: "For ask: what to look for, like \"pets\" or \"ending early\"" },
      term: { type: "string", description: "For set: landlord, tenant, address, start, end, rent, dueDay, lateFee, deposit, noticeToEnd, repairs, entry, pets or renewal" },
      value: { type: "string", description: "For set: the value (dates YYYY-MM-DD, amounts in dollars)" },
      use_ai: { type: "boolean", description: "For read: use the AI model (default when AI is set up)" } }, required: ["action"] },
    edits: true,
    guide: "lease_terms reads a lease's key terms with quotes and pages, answers what the lease says about something, and fills the renter tools once the person confirms.",
    run: async (args, ctx) => {
      const L = LeaseTerms, a = args.action || "show";
      const shown = () => { const l = L.read(caseData); return l ? { cite: l.cite, confirmed: l.confirmed, readBy: l.readBy, terms: Object.fromEntries(Object.entries(l.terms).map(([k, x]) => [k, { value: L.display(k, x.value), quote: x.quote, page: x.cite }])), missing: L.TERMS.filter(t => !l.terms[t.key]).map(t => t.key) } : null; };
      if (a === "show") return { result: { lease: shown(), candidates: leaseCandidates().map(c => c.ex.id) } };
      if (a === "ask") {
        if (!L.read(caseData)) return ctx.fail("Read the lease first (action read).");
        const found = L.ask(caseData, args.question, leaseTermPages());
        return { result: { question: args.question, found, note: found.length ? "Quote the lease's words with the page; don't say what they mean legally." : "Nothing matched; suggest other words or reading the lease." } };
      }
      const blocked = ctx.claimEdit(); if (blocked) return ctx.fail(blocked);
      if (a === "read") {
        const all = CaseDocs.exhibits(caseData) || [];
        const ex = args.exhibit ? all.find(x => String(x.id).toLowerCase() === String(args.exhibit).toLowerCase()) : (leaseCandidates()[0] || {}).ex;
        if (!ex) return ctx.fail(args.exhibit ? `No ${args.exhibit}.` : "No exhibit looks like a lease. Ask the person which one it is, or to upload it.");
        const r = await readLeaseTerms(ex, { useModel: args.use_ai == null ? !!window.aiAvailable : !!args.use_ai, outside: ctx.inPool });
        if (r.error) return ctx.fail(r.error);
        saveCaseState();
        return { result: { lease: shown(), kept: !!r.kept, note: "Ask the person to check each term against its quote and page, then confirm in My lease." }, step: { text: `Read the lease in ${ex.id}` } };
      }
      if (a === "set") { const r = L.setTerm(caseData, args.term, { value: args.value }); if (r.error) return ctx.fail(r.error); saveCaseState(); return { result: { lease: shown() }, step: { text: `Set the lease's ${args.term}` } }; }
      if (a === "fill") {
        const l = L.read(caseData);
        if (!l || !l.confirmed) return ctx.fail("The person has to confirm the lease terms first, in My lease.");
        const r = fillFromLease();
        return { result: r, step: { text: Object.keys(r.filled).length ? `Filled ${Object.keys(r.filled).join(", ")} from the lease` : "Nothing to fill" } };
      }
      return ctx.fail("action is show, read, ask, set or fill.");
    }
  });
})();
