// Shared module: the chat widget's Agent mode (issue #80). Pure logic, no DOM: which tools the agent gets on top
// of the read-only chat tools, how a tool call names an exhibit and pages, and the limits that keep one run from
// looping. case-chat.js runs the conversation; tests load this with require().
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ChatAgent = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const MODES = ["chat", "agent"];

  // One run is one user message: the model may call tools for this many rounds before it has to answer
  const MAX_TURNS = { chat: 4, agent: 12 };
  // Re-analysis reads page images with the AI, so a run may do only so many, and the same exhibit only twice
  const MAX_ACTIONS_PER_RUN = 6;
  const MAX_REANALYSES_PER_EXHIBIT = 2;
  const MAX_PAGES_PER_ACTION = 4;

  const ACTION_TOOLS = [
    {
      type: "function",
      function: {
        name: "reanalyze_exhibit",
        description:
          "Have the AI look at an exhibit again (its page images and text) and update the exhibit's description and relevance. " +
          "Use it when a description is missing, thin or wrong, or to answer a focused question about what an exhibit shows. " +
          `At most ${MAX_PAGES_PER_ACTION} pages at a time. Returns the updated description and relevance.`,
        parameters: {
          type: "object",
          properties: {
            exhibitId: { type: "string", description: "Exhibit ID or number, e.g. 'Exhibit 2' or '2'." },
            pages: {
              type: "array",
              items: { type: "integer" },
              description: "1-based page numbers to look at. Omit for the whole exhibit (first pages only if it is long)."
            },
            question: { type: "string", description: "What to look for, answered in the exhibit's relevance. Optional." }
          },
          required: ["exhibitId"]
        }
      }
    }
  ];
  const ACTION_NAMES = ACTION_TOOLS.map(t => t.function.name);

  const normalizeMode = mode => (MODES.includes(mode) ? mode : "chat");
  const isActionTool = name => ACTION_NAMES.includes(name);

  // The tools offered to the model: always the read-only ones, plus actions in Agent mode
  function toolsFor(mode, readOnlyTools) {
    const base = Array.isArray(readOnlyTools) ? readOnlyTools : [];
    return normalizeMode(mode) === "agent" ? [...base, ...ACTION_TOOLS] : base;
  }

  function parseArgs(raw) {
    if (raw && typeof raw === "object") return raw;
    try {
      const parsed = JSON.parse(raw || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  // "Exhibit 2", "2", "exhibit 2", "Ex. 2" or the exhibit's own id; -1 when nothing matches
  function findExhibitIndex(exhibits, ref) {
    const list = Array.isArray(exhibits) ? exhibits : [];
    const needle = String(ref ?? "").toLowerCase().trim();
    if (!needle) return -1;
    const byId = list.findIndex(ex => String(ex?.id || "").toLowerCase().trim() === needle);
    if (byId !== -1) return byId;
    const number = needle.match(/^(?:exhibit|ex\.?)?\s*#?\s*(\d+)$/);
    if (!number) return -1;
    const index = parseInt(number[1], 10) - 1;
    return index >= 0 && index < list.length ? index : -1;
  }

  // Valid, unique, in order, and capped; [] when the exhibit has no pages to pick from
  function pickPages(requested, pageCount) {
    const count = Math.max(0, parseInt(pageCount, 10) || 0);
    if (!count) return [];
    const raw = Array.isArray(requested) ? requested : requested == null || requested === "" ? [] : [requested];
    const wanted = [...new Set(raw.map(p => parseInt(p, 10)).filter(n => n >= 1 && n <= count))].sort((a, b) => a - b);
    const pages = wanted.length ? wanted : Array.from({ length: count }, (_, i) => i + 1);
    return pages.slice(0, MAX_PAGES_PER_ACTION);
  }

  function createRun(mode) {
    return { mode: normalizeMode(mode), stopped: false, actions: 0, perExhibit: {} };
  }

  // Why an action may not run now, or null; counted only once it is allowed
  function claimAction(run, exhibitKey) {
    if (run.stopped) return "The user stopped the agent.";
    if (run.mode !== "agent") return "Actions are only available in Agent mode. Ask the user to switch the chat to Agent.";
    if (run.actions >= MAX_ACTIONS_PER_RUN) {
      return `This run already took ${MAX_ACTIONS_PER_RUN} actions, the most allowed. Summarize what you found instead.`;
    }
    const done = run.perExhibit[exhibitKey] || 0;
    if (done >= MAX_REANALYSES_PER_EXHIBIT) {
      return `${exhibitKey} was already re-analyzed ${done} times in this run. Use what you have.`;
    }
    run.actions += 1;
    run.perExhibit[exhibitKey] = done + 1;
    return null;
  }

  function pageList(pages) {
    if (!pages.length) return "";
    if (pages.length === 1) return `page ${pages[0]}`;
    const contiguous = pages.every((p, i) => i === 0 || p === pages[i - 1] + 1);
    return contiguous ? `pages ${pages[0]}–${pages[pages.length - 1]}` : `pages ${pages.join(", ")}`;
  }

  // The line shown in the chat thread for one step the agent took
  function stepText(exhibitId, pages, question, outcome) {
    const where = pageList(pages);
    const what = `${exhibitId}${where ? ` (${where})` : ""}`;
    const focus = question ? ` — “${String(question).trim()}”` : "";
    if (outcome === "failed") return `Couldn't re-analyze ${what}.`;
    return `Re-analyzed ${what}${focus}`;
  }

  const SYSTEM_ADDENDUM = [
    "",
    "AGENT MODE:",
    "You can act on the case as well as answer questions. Work toward what the user asked, step by step:",
    "1. Read before you act: check exhibits with get_exhibit or search_case first.",
    "2. Use reanalyze_exhibit when an exhibit's description is missing, thin or wrong, or to answer a focused question about what an exhibit shows. Give a question whenever you have one.",
    `3. You may take at most ${MAX_ACTIONS_PER_RUN} actions per message, and re-analyze one exhibit at most ${MAX_REANALYSES_PER_EXHIBIT} times.`,
    "4. When a decision is the user's (which claim to bring, what a fact means), ask them in your reply instead of guessing; they answer in the chat.",
    "5. Finish with a short summary of what you did and what the user should do next."
  ].join("\n");

  return {
    MODES,
    MAX_TURNS,
    MAX_ACTIONS_PER_RUN,
    MAX_REANALYSES_PER_EXHIBIT,
    MAX_PAGES_PER_ACTION,
    ACTION_TOOLS,
    SYSTEM_ADDENDUM,
    normalizeMode,
    isActionTool,
    toolsFor,
    parseArgs,
    findExhibitIndex,
    pickPages,
    createRun,
    claimAction,
    stepText
  };
});
