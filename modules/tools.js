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
      description: "Retrieve a specific discovery item by its 1-based number (e.g., Interrogatory No. 5), or list all items in that discovery set.",
      parameters: {
        type: "object",
        properties: {
          kind: {
            type: "string",
            enum: ["interrogatories", "documentRequests", "requestsForAdmission"],
            description: "Which discovery list to inspect."
          },
          number: {
            type: "integer",
            description: "1-based item number (e.g., 5 for Interrogatory No. 5). Omit to list all items in the set."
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
      name: "get_answer",
      description: "Read the opposing party's Answer summary, notes, and extracted OCR text.",
      parameters: { type: "object", properties: {} }
    }
  },
  {
    type: "function",
    function: {
      name: "get_timeline",
      description: "Retrieve all chronological facts, dates, linked exhibits, and admission statuses from the case timeline.",
      parameters: { type: "object", properties: {} }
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
        requestsForAdmission: "Request for Admission"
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
          requestsForAdmission: (caseData.requestsForAdmission || []).length
        }
      };

    case "get_discovery_item": {
      const list = Array.isArray(caseData[args.kind]) ? caseData[args.kind] : [];
      if (!list.length) return { error: `No items found in ${args.kind}.` };

      if (typeof args.number === "number") {
        const item = list[args.number - 1];
        if (!item) return { error: `${args.kind} #${args.number} not found (total items: ${list.length}).` };
        const text = typeof item === "string" ? item : (item.text || "");
        const response = typeof item === "object" ? (item.response || "") : "";
        return { kind: args.kind, number: args.number, id: item.id || null, text, response, needsAnswer: !response.trim() };
      }

      return {
        kind: args.kind,
        total: list.length,
        items: list.map((it, i) => ({
          number: i + 1,
          text: typeof it === "string" ? it : (it.text || ""),
          hasResponse: Boolean(typeof it === "object" && (it.response || "").trim())
        }))
      };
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
      return {
        total: (caseData.timeline || []).length,
        events: (caseData.timeline || []).map((ev, i) => ({ number: i + 1, ...ev }))
      };

    case "get_production_requests": {
      const plan = ProductionExport.plan(caseData);
      const byKey = new Map(plan.map(e => [ProductionExport.keyOf(e.ex), e]));
      const requests = ProductionExport.requests(caseData);
      const bates = BatesNumbering.getBatesConfig(caseData);
      if (!requests.length) return { requests: [], note: "The case has none of the other side's requests for production.", bates };
      return {
        bates,
        evidenceCount: plan.length,
        requests: requests.map(r => ({
          number: r.number,
          text: r.text,
          response: r.response,
          linkedExhibits: r.exhibits.map(k => byKey.get(k)).filter(Boolean).map(e => ({
            exhibit: e.label,
            file: ProductionExport.sourceOf(e.ex),
            bates: e.batesEnd && e.batesEnd !== e.batesStart ? `${e.batesStart} – ${e.batesEnd}` : e.batesStart,
            originalStored: e.originals.length > 0
          }))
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
          : { type: "exhibit without the user's description", exhibit: item.exhibitId, sourceFile: item.sourceFile, title: item.title })
      };
    }

    case "search_case": {
      const q = (args.query || "").toLowerCase().trim();
      if (!q) return { error: "Empty search query." };

      const matches = { interrogatories: [], documentRequests: [], requestsForAdmission: [], timeline: [], exhibits: [] };

      ["interrogatories", "documentRequests", "requestsForAdmission"].forEach((kind) => {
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