// modules/tools.js (Global script compatible — works alongside your existing chat.js)
window.CHAT_TOOLS = [
  {
    type: "function",
    function: {
      name: "get_case_overview",
      description: "Get party names, role (PLAINTIFF/DEFENDANT), court type, county, case number, judge, claim summary, relief requested, and item counts across the case.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "get_discovery_item",
      description: "Retrieve a discovery request by the number it was served with (as the case's discovery lists show it), or list every request of a kind. Each side numbers its own requests, so give side with a number: theirs (their requests to us, which we respond to) or ours (our requests, which they respond to). suggest_responses uses the same numbers and sides.",
      parameters: {
        type: "object",
        properties: {
          kind: {
            type: "string",
            enum: ["interrogatories", "documentRequests", "admissions"],
            description: "Which discovery list to inspect."
          },
          number: {
            type: "integer",
            description: "The request's number, e.g. 5 for Interrogatory No. 5. Omit to list all requests of the kind."
          },
          side: {
            type: "string",
            enum: ["theirs", "ours"],
            description: "Whose requests: theirs (served on us) or ours (served on them). Omit to list both."
          }
        },
        required: ["kind"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_exhibit",
      description: "Read the description, attorney/user notes, relevance, and extracted OCR text of a specific exhibit (or list all exhibits if exhibitId is omitted).",
      parameters: {
        type: "object",
        properties: {
          exhibitId: {
            type: "string",
            description: "Exhibit ID or number (e.g., 'Exhibit 1' or '1'). Omit to list all exhibits."
          },
          page: {
            type: "integer",
            description: "Optional 1-based page number to inspect within a multi-page exhibit."
          }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "read_document",
      description: "Read the text of any uploaded document page by page: the Answer, a discovery document ('Discovery 2') or an exhibit. Omit document to list every document with its label, file name and page count. Long documents come back a few pages at a time.",
      parameters: {
        type: "object",
        properties: {
          document: { type: "string", description: "The document's label ('Answer', 'Discovery 2', 'Exhibit 3') or file name. Omit to list documents." },
          fromPage: { type: "integer", description: "First page to read (1-based). Default 1." },
          toPage: { type: "integer", description: "Last page to read. Default: as far as fits." }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "check_discovery_document",
      description: "Compare a discovery document (interrogatories, requests for production or admission, or the answers to them) with the case. Lists each numbered request the app can read, its page, and whether the case has it, plus gaps: numbers the app couldn't find (1, 2 and 4 found means 3 is probably on the pages between). Read those pages with read_document to find what was missed.",
      parameters: {
        type: "object",
        properties: { document: { type: "string", description: "The document's label ('Discovery 2') or file name." } },
        required: ["document"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "get_answer",
      description: "Read the opposing party's Answer summary, notes, and extracted OCR text.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "get_timeline",
      description: "Retrieve the chronological facts, dates, linked exhibits, and admission statuses from the case timeline (the chronology). A long chronology comes a page at a time: give from and limit, or a query (words that must all appear) or a status to find facts.",
      parameters: { type: "object", properties: {
        from: { type: "integer", description: "Fact number to start at (default 1); with a query or status, the position among the matches" },
        limit: { type: "integer", description: "Most facts to return (default: all of them up to 60)" },
        query: { type: "string", description: "Words that must all appear in the fact, its date or its response" },
        status: { type: "string", description: "Only facts with this status, such as Admitted, Denied or Pending" }
      } }
    }
  },
  {
    type: "function",
    function: {
      name: "get_production_requests",
      description: "List the other side's requests for production (RFP 1, 2, …) with each one's current response and the exhibits linked to it as responsive (with their Bates ranges and whether the original file is stored). Also gives the case's Bates settings.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "get_case_board",
      description: "Read the case board: each claim (count) with the elements that must be proven for it (refs like 'Count 1 element 2'), each element's proof status (admitted, supported, disputed, none) and what is connected to it; every link (suggestion: true marks ones the user hasn't accepted); the notes; and the items that can go on the board (facts with the other side's response, exhibits with their page count, interrogatories and requests with their answers), with whether each is on it already. Links show the exhibit pages they cite.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "search_depositions",
      description: "Deposition transcripts (exhibits marked as transcripts, under Evidence → Depositions): list them, find lines containing words (each hit has its citation, e.g. 'Smith Dep. 42:7'), or read lines from:to of one transcript as page:line ('42:7' to '42:19'). Cite testimony this way. With person, also returns the material for that person's deposition outline (chronology facts mentioning them with their status, exhibits, discovery answers, earlier testimony).",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Words to find (every word must be on the line)." },
          exhibitId: { type: "string", description: "Limit to one transcript, e.g. 'Exhibit 9'; needed with from/to." },
          from: { type: "string", description: "First line to read, page:line." },
          to: { type: "string", description: "Last line to read, page:line." },
          person: { type: "string", description: "A name from get_people, for outline material." }
        }
      }
    }
  },
  {
    type: "function",
    function: {
      name: "check_citations",
      description: "Check every case and statute citation in some text, or in one of the case's saved documents, against CourtListener's citation database. Returns each citation as found, not found (it may not exist), mismatch (the case name or year written doesn't match the case it points to), ambiguous, or not checked, with the real case name. Run it on anything you write that cites authority, and fix or remove every not found or mismatch before calling the work done.",
      parameters: { type: "object", properties: { text: { type: "string", description: "Text to check" }, document: { type: "string", description: "Or the title of a saved document to check" } } }
    }
  },
  {
    type: "function",
    function: {
      name: "get_people",
      description: "Read the people in the case (parties, witnesses, counsel, experts), with contact details and where each is mentioned (exhibit pages, chronology facts, discovery); proposed: true marks ones the user hasn't kept. Also the 'persons with knowledge' lines for an interrogatory answer, and the exhibits that mention counsel (possibly privileged).",
      parameters: { type: "object", properties: { name: { type: "string", description: "One person's name, for every place they are mentioned. Without it, each person's list is cut to the first few with a count." } } }
    }
  },
  {
    type: "function",
    function: {
      name: "get_damages",
      description: "Read the damages table: each line's category, item, date, amount and the exhibit page behind it (proposed: true marks lines the user hasn't kept), totals by category, the prejudgment interest setting and the total with interest. Use it to answer interrogatories about damages.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "get_action_items",
      description: "List what the case still needs, as the Actions required panel shows it: discovery served on us that awaits our response (with due dates) and exhibits the user hasn't described yet.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "search_case",
      description: "Keyword search across all exhibits (descriptions + OCR text), timeline events, claim summary, discovery sets, and the Answer.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "Keyword or phrase to search for." }
        },
        required: ["query"]
      }
    }
  },
  {
    type: "function",
    function: {
      name: "search_public_records",
      description: "Look up public records for a person or organization: federal court cases naming them (CourtListener / RECAP) and, for organizations when the server has an OpenCorporates token, company registrations with status, registered agent and address. Use it to find other lawsuits against a party or who an LLC's registered agent is. A name match isn't proof it's the same party, so say so. The user can save findings from People → Research.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string", description: "The person's or organization's name, as listed in People or the case." },
          companies: { type: "boolean", description: "Also look up company registrations (organizations only)." }
        },
        required: ["name"]
      }
    }
  }
];

window.describeToolActivity = function describeToolActivity(toolName, rawArgs = {}, stepPrefix = "") {
  const statusEl = document.getElementById("chatStatusText");
  if (!statusEl) return;

  let args = {};
  try {
    args = typeof rawArgs === "string" ? JSON.parse(rawArgs || "{}") : (rawArgs || {});
  } catch {
    args = {};
  }

  let message = "";
  switch (toolName) {
    case "get_case_overview":
      message = "Reviewing overall case details, parties, and claim summary…";
      break;
    case "get_discovery_item": {
      const labels = {
        interrogatories: "Interrogatory",
        documentRequests: "Document Request",
        admissions: "Request for Admission"
      };
      const label = labels[args.kind] || "discovery item";
      message = typeof args.number === "number"
        ? `Reading ${label} No. ${args.number}…`
        : `Listing all ${label}s in the case…`;
      break;
    }
    case "get_exhibit":
      if (!args.exhibitId) {
        message = "Scanning index of all uploaded exhibits…";
      } else {
        message = args.page
          ? `Reading ${args.exhibitId} (Page ${args.page}) OCR text…`
          : `Reading ${args.exhibitId} description and extracted OCR text…`;
      }
      break;
    case "get_answer":
      message = "Reading the opposing party's Answer and extracted text…";
      break;
    case "get_timeline":
      message = "Reviewing chronological events and admission statuses on the timeline…";
      break;
    case "get_action_items":
      message = "Checking what the case still needs…";
      break;
    case "get_production_requests":
      message = "Reading their requests for production and what answers each…";
      break;
    case "get_case_board":
      message = "Reading the case board and what proves each claim…";
      break;
    case "read_document":
      message = args.document
        ? `Reading ${args.document}${args.fromPage ? ` from page ${args.fromPage}` : ""}…`
        : "Listing the case's documents…";
      break;
    case "check_discovery_document":
      message = `Checking ${args.document || "the discovery document"} against the case…`;
      break;
    case "search_public_records":
      message = `Looking up public records for ${args.name || "the party"}…`;
      break;
    case "search_case":
      message = args.query
        ? `Searching exhibits, discovery, and timeline for "${args.query}"…`
        : "Searching across all case records…";
      break;
    default:
      message = `Running ${toolName}…`;
  }

  statusEl.textContent = `${stepPrefix}${message}`;
};

/** get_timeline: every fact of a short chronology, or a page of a long one (by position, words or status) */
window.timelineForAgent = function timelineForAgent(data, { from, limit, query, status } = {}) {
  const all = (data.timeline || []).map((ev, i) => (ev && typeof ev === "object" ? { number: i + 1, ...ev } : { number: i + 1, event: String(ev ?? "") }));
  const words = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  const want = String(status || "").trim().toLowerCase();
  const matches = all.filter(ev => {
    if (want && !String(ev.status || "").toLowerCase().includes(want)) return false;
    if (!words.length) return true;
    const text = `${ev.date || ""} ${ev.event || ""} ${ev.response || ""} ${ev.status || ""}`.toLowerCase();
    return words.every(w => text.includes(w));
  });
  const filtered = Boolean(words.length || want);
  const start = Math.max(1, Math.floor(Number(from)) || 1);
  const size = Math.min(200, Math.max(1, Math.floor(Number(limit)) || 60));
  const events = matches.slice(start - 1, start - 1 + size);
  const out = { total: all.length, events };
  if (filtered) out.matched = matches.length;
  if (events.length < matches.length) {
    out.from = start;
    out.shown = events.length;
    const next = start + events.length;
    out.more = next <= matches.length
      ? `${matches.length - next + 1} more${filtered ? " matches" : " facts"}: call get_timeline again with from: ${next}${filtered ? " and the same query or status" : ""}, or narrow it with a query or a status.`
      : "";
    if (!out.more) delete out.more;
  }
  return out;
};

window.executeChatTool = async function executeChatTool(name, rawArgs = {}) {
  const args = typeof rawArgs === "string" ? JSON.parse(rawArgs || "{}") : (rawArgs || {});

  function formatExhibit(ex, index, pageNum = null) {
    const pages = Array.isArray(ex.pages) ? ex.pages : [];
    let pagesText = "";
    if (pageNum && pages[pageNum - 1]) {
      pagesText = `[Page ${pageNum} of ${pages.length}]\n${pages[pageNum - 1].rawText || ""}`;
    } else if (pages.length > 0) {
      pagesText = pages.map((p, i) => `[Page ${i + 1}]\n${p.rawText || ""}`).join("\n\n");
    } else {
      pagesText = ex.rawText || "";
    }

    return {
      number: index + 1,
      id: ex.id || `Exhibit ${index + 1}`,
      sourceFile: ex.sourceFile || "",
      tags: CaseDocs.customTags(ex),
      description: ex.userDescription || ex.description || "",
      summary: ex.description || "",
      relevance: ex.relevance || "",
      pageCount: pages.length || 1,
      text: pagesText.slice(0, 14000)
    };
  }

  switch (name) {
    case "get_case_overview":
      return {
        partyRole: caseData.partyRole || "PLAINTIFF",
        caseInfo: caseData.caseInfo || {},
        claimSummary: caseData.claimSummary || "",
        relief: caseData.relief || "",
        counts: {
          exhibits: (CaseDocs.exhibits(caseData) || []).length,
          hasAnswer: Boolean((CaseDocs.answer(caseData)?.pages || []).length > 0),
          timeline: (caseData.timeline || []).length,
          interrogatories: (caseData.interrogatories || []).length,
          documentRequests: (caseData.documentRequests || []).length,
          requestsForAdmission: DiscoveryResponse.entries(caseData, "admissions").length
        }
      };

    case "read_document": {
      if (!args.document) {
        const list = DiscoveryAudit.listDocuments(caseData);
        if (!list.length) return { error: "No documents uploaded yet." };
        return list.map(d => ({ label: d.label, kind: d.kind, file: d.name, pages: d.pageCount }));
      }
      const found = DiscoveryAudit.findDocument(caseData, args.document);
      if (!found) return { error: `Document "${args.document}" not found. Call read_document without a document to list them.` };
      return { document: found.label, file: found.name, ...DiscoveryAudit.readPages(found.doc, { from: args.fromPage, to: args.toPage }) };
    }

    case "check_discovery_document": {
      const found = DiscoveryAudit.findDocument(caseData, args.document);
      if (!found) return { error: `Document "${args.document}" not found. Call read_document without a document to list them.` };
      return { document: found.label, file: found.name, ...DiscoveryAudit.audit(caseData, found.doc) };
    }

    case "get_discovery_item": {
      if (args.kind === "requestsForAdmission") args.kind = "admissions";
      if (!DiscoveryResponse.isKind(args.kind)) return { error: "kind must be interrogatories, documentRequests or admissions." };
      // Numbered per side as served, the same way the case's lists and suggest_responses number them
      const k = DiscoveryResponse.KINDS[args.kind];
      const role = caseData.partyRole;
      const list = Array.isArray(caseData[k.listKey]) ? caseData[k.listKey] : [];
      const numbers = DiscoveryResponse.servedNumbers(list, role);
      const all = [];
      list.forEach((item, i) => {
        if (!item || typeof item !== "object") return;
        const text = DiscoveryResponse.requestText(args.kind, item);
        if (!text) return;
        const status = DiscoveryResponse.statusOf(args.kind, item);
        const response = String(item.response || "").trim();
        all.push({
          number: numbers[i],
          side: PartySide.isOurs(item, role) ? "ours" : "theirs",
          text, status, response,
          needsResponse: DiscoveryResponse.needsResponse(args.kind, status, response)
        });
      });
      const side = args.side === "ours" || args.side === "theirs" ? args.side : null;
      const items = side ? all.filter(e => e.side === side) : all;
      if (!items.length) return { error: `No ${side ? `${side === "ours" ? "of our" : "of their"} ` : ""}${k.plural} in the case.` };
      if (typeof args.number === "number") {
        const hits = items.filter(e => e.number === args.number);
        if (!hits.length) return { error: `${k.itemLabel} No. ${args.number} not found${side ? ` among ${side === "ours" ? "our" : "their"} requests` : ""}. Numbers: ${items.map(e => `${e.side} ${e.number}`).join(", ")}.` };
        if (hits.length > 1) return { kind: args.kind, matches: hits, note: "Both sides have a request with this number; give side to pick one." };
        return { kind: args.kind, ...hits[0] };
      }
      return { kind: args.kind, total: items.length, items: items.map(({ number, side: who, text, status, needsResponse }) => ({ number, side: who, text, status, needsResponse })) };
    }

    case "get_exhibit": {
      const exhibits = CaseDocs.exhibits(caseData) || [];
      if (!exhibits.length) return { error: "No exhibits uploaded yet." };

      if (!args.exhibitId) {
        return exhibits.map((ex, i) => ({
          number: i + 1,
          id: ex.id || `Exhibit ${i + 1}`,
          sourceFile: ex.sourceFile || "",
          tags: CaseDocs.customTags(ex),
          description: ex.userDescription || ex.description || "",
          pageCount: Array.isArray(ex.pages) ? ex.pages.length : 1
        }));
      }

      const needle = String(args.exhibitId).toLowerCase().trim();
      const idx = exhibits.findIndex(
        (ex, i) =>
          (ex.id || "").toLowerCase() === needle ||
          `exhibit ${i + 1}` === needle ||
          String(i + 1) === needle
      );
      if (idx === -1) return { error: `Exhibit "${args.exhibitId}" not found.` };
      return formatExhibit(exhibits[idx], idx, args.page || null);
    }

    case "get_answer": {
      const answer = CaseDocs.answer(caseData);
      if (!answer || (!answer.description && !(answer.pages || []).length)) {
        return { error: "No Answer document uploaded yet." };
      }
      const pagesText = (answer.pages || []).map((p, i) => `[Page ${i + 1}]\n${p.rawText || ""}`).join("\n\n");
      return {
        description: answer.userDescription || answer.description || "",
        attorneyNotes: answer.attorneyDescription || "",
        pageCount: (answer.pages || []).length,
        text: pagesText.slice(0, 14000)
      };
    }

    case "get_timeline":
      return timelineForAgent(caseData, args);

    case "search_depositions": {
      const out = { transcripts: Depositions.transcripts(caseData).map(ex => { const ls = Depositions.lines(ex); return { exhibit: ex.id, witness: ex.deposition.witness, date: ex.deposition.date || "", lines: ls.length, pages: ls.length ? `${ls[0].page}–${ls[ls.length - 1].page}` : "" }; }) };
      if (args.query) out.hits = Depositions.search(caseData, args.query, { exhibit: args.exhibitId }).map(h => ({ cite: h.cite, exhibit: h.exhibit, text: h.text }));
      if (args.from) out.quote = Depositions.quote(caseData, args.exhibitId, args.from, args.to || args.from);
      if (args.person) {
        const p = People.list(caseData).find(x => [x.name, ...(x.aliases || [])].some(n => n.toLowerCase() === String(args.person).trim().toLowerCase()));
        out.outlineMaterial = p ? Depositions.outlineSections(caseData, p) : { error: `${args.person} isn't under People.` };
      }
      return out;
    }

    case "check_citations": {
      let text = String(args.text || "");
      if (!text && args.document) {
        const want = String(args.document).toLowerCase();
        const draft = (caseData.drafts || []).find(d => (d.title || "").toLowerCase() === want) || (caseData.drafts || []).find(d => (d.title || "").toLowerCase().includes(want));
        if (!draft) return { error: `No saved document titled "${args.document}".`, documents: (caseData.drafts || []).map(d => d.title) };
        const div = document.createElement("div"); div.innerHTML = draft.html || ""; text = div.innerText || div.textContent || "";
      }
      if (!text.trim()) return { error: "Give text or a document title to check." };
      const result = await runCitationCheck(text);
      return {
        summary: CitationCheck.summarize(result.findings),
        checkedAgainstCourtListener: result.available,
        ...(result.error ? { serviceError: result.error } : {}),
        citations: result.findings.map(f => ({ citation: f.citation, writtenName: f.writtenName || undefined, status: f.status, note: f.note, caseFound: f.matches[0] ? `${f.matches[0].name}${f.matches[0].year ? ` (${f.matches[0].year})` : ""}` : undefined }))
      };
    }

    case "get_people": {
      if (args && String(args.name || "").trim() && !People.forAgent(caseData, args.name).length) return { error: `No one called "${args.name}" in People. Names: ${People.list(caseData).map(p => p.name).join("; ") || "(none yet)"}` };
      return {
        people: People.forAgent(caseData, args && args.name),
        personsWithKnowledge: People.personsWithKnowledge(caseData),
        possiblyPrivileged: People.possiblyPrivileged(caseData),
        privilegeCheck: PrivilegeScreen.unreviewed(caseData).map(f => ({ exhibit: f.label, why: PrivilegeScreen.describe(f) })),
        roles: People.ROLES
      };
    }

    case "get_damages": {
      const d = Damages.state(caseData);
      const t = Damages.totals(caseData);
      return {
        lines: d.lines.map(l => ({ category: l.category, item: l.description, date: l.date, amount: Damages.money(l.amount), supportedBy: l.cite, ...(l.proposed ? { proposed: true } : {}) })),
        byCategory: t.byCategory.map(c => ({ category: c.category, amount: Damages.money(c.amount) })),
        total: Damages.money(t.principal),
        interest: d.interest.rate ? { ratePercent: d.interest.rate, from: d.interest.from || "each item's date", to: d.interest.to || "today", amount: Damages.money(t.interest), totalWithInterest: Damages.money(t.total) } : null,
        categories: Damages.CATEGORIES
      };
    }

    case "get_case_board": {
      const out = CaseBoard.agentView(caseData);
      if (!out.claims.length) out.note = "The case has no counts, so there are no claims to prove yet.";
      else if (!out.claims.some(c => c.elements.length)) out.note = "No claim has elements yet: add_claim_elements adds them (Agent mode).";
      return out;
    }
    case "get_production_requests": {
      const plan = ProductionExport.plan(caseData);
      const byKey = new Map(plan.map(e => [ProductionExport.keyOf(e.ex), e]));
      const requests = ProductionExport.requests(caseData);
      const bates = BatesNumbering.getBatesConfig(caseData);
      if (!requests.length) return { requests: [], note: "The case has none of the other side's requests for production.", bates };
      const produced = ProductionHistory.produced(caseData);
      return {
        bates,
        evidenceCount: plan.length,
        pastProductions: ProductionHistory.list(caseData).map(ProductionHistory.describe),
        changedSinceProduced: ProductionHistory.changed(caseData, plan).map(c => `${c.label} (Production ${c.production}): ${c.what}`),
        withheldExhibits: plan.filter(e => ProductionExport.privilegeOf(e.ex)).map(e => e.label),
        requests: requests.map(r => ({
          number: r.number,
          text: r.text,
          response: r.response,
          linkedExhibits: r.exhibits.filter(k => byKey.has(k)).map(k => [k, byKey.get(k)]).map(([k, e]) => ({
            exhibit: e.label,
            pageCount: e.pages.length,
            ...(r.pages[k] ? { pagesProduced: ProductionExport.pagesText(r.pages[k]) } : {}),
            file: ProductionExport.sourceOf(e.ex),
            bates: e.batesEnd && e.batesEnd !== e.batesStart ? `${e.batesStart} – ${e.batesEnd}` : e.batesStart,
            originalStored: e.originals.length > 0,
            ...(produced.get(ProductionExport.keyOf(e.ex))?.requests.has(r.number) ? { alreadyProduced: true } : {}),
            ...(ProductionExport.privilegeOf(e.ex) ? { withheld: ProductionExport.privilegeOf(e.ex) } : {})
          })),
          ...(r.suggestions.length ? { suggestedNotYetAccepted: r.suggestions.map(x => ({ exhibit: byKey.get(x.key)?.label || x.key, reason: x.reason, ...(x.pages ? { pages: ProductionExport.pagesText(x.pages) } : {}) })) } : {})
        }))
      };
    }

    case "get_action_items": {
      const items = typeof window.getActionItems === "function" ? window.getActionItems() : [];
      if (!items.length) return { total: 0, note: "Nothing needs attention right now." };
      return {
        total: items.length,
        items: items.map(item => item.type === "DISCOVERY_UNANSWERED"
          ? {
              type: "discovery awaiting our response",
              title: item.title,
              overdue: item.overdue,
              dueSoon: item.dueSoon,
              requests: item.items.slice(0, 25).map(entry => ({ label: entry.label, text: String(entry.text || "").slice(0, 200), dueOn: entry.dueOn }))
            }
          : item.type === "DEEMED_ADMITTED"
          ? {
              type: "our requests for admission deemed admitted (no response in time)",
              title: item.title,
              requests: item.items.slice(0, 25).map(entry => ({ label: entry.label, text: String(entry.text || "").slice(0, 200), dueWas: entry.dueOn }))
            }
          : { type: "exhibit without the user's description", exhibit: item.exhibitId, sourceFile: item.sourceFile, title: item.title })
      };
    }

    case "search_public_records": {
      const name = String(args.name || "").trim();
      if (!name) return { error: "Give a name to look up." };
      const out = { name };
      try {
        const dockets = await fetchRecords("dockets", name);
        out.federalCases = PublicRecords.otherCasesText(name, dockets);
        out.cases = dockets.results.slice(0, 10).map(d => ({ title: PublicRecords.docketTitle(d), detail: PublicRecords.docketSummary(d), url: d.url }));
      } catch (err) { out.federalCasesError = err.message; }
      if (args.companies || PublicRecords.isOrganization({ name })) {
        try {
          const companies = await fetchRecords("companies", name, recordsStateOf().code);
          out.companies = companies.results.slice(0, 8).map(c => ({ title: PublicRecords.companyTitle(c), detail: PublicRecords.companySummary(c), url: c.url }));
        } catch (err) { out.companiesError = err.message; }
      }
      out.note = "State and county court records, property, UCC and license searches aren't available as lookups: point the user to People → Research, which links to them.";
      return out;
    }

    case "search_case": {
      const q = (args.query || "").toLowerCase().trim();
      if (!q) return { error: "Empty search query." };

      const matches = { interrogatories: [], documentRequests: [], timeline: [], exhibits: [] };

      ["interrogatories", "documentRequests"].forEach((kind) => {
        (caseData[kind] || []).forEach((it, i) => {
          const text = typeof it === "string" ? it : `${it.text || ""} ${it.response || ""}`;
          if (text.toLowerCase().includes(q)) matches[kind].push({ number: i + 1, text: it.text || it });
        });
      });

      (caseData.timeline || []).forEach((ev, i) => {
        if (`${ev.date || ""} ${ev.event || ""} ${ev.exhibit || ""}`.toLowerCase().includes(q)) {
          matches.timeline.push({ number: i + 1, ...ev });
        }
      });

      (CaseDocs.exhibits(caseData) || []).forEach((ex, i) => {
        const formatted = formatExhibit(ex, i);
        if (`${formatted.description} ${formatted.relevance} ${formatted.text}`.toLowerCase().includes(q)) {
          matches.exhibits.push({ id: formatted.id, description: formatted.description, snippet: formatted.text.slice(0, 400) });
        }
      });

      return matches;
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
};