// Shared module: AgentBench
// The test bench's agent tasks (issue #590): whole jobs, not single readings. Each task gives a model a fictional
// case, a request and the tools to act, runs it through the same document loop the agent and its subagents use
// (DocBrowser.browse: list, outline, read, search, then act), and scores the end state: the right changes, nothing
// extra, whether it asked instead of guessing, whether it finished, and how many requests it took.
// `npm run eval -- --agent` runs them (dev tools/ai-eval.js); their scores show in AI settings → Tested models as
// "Agent tasks" and feed Model for each job's suggestion for the agent.
//
// Dual-format, no DOM code: require()d by the eval script and tests, imported in the browser (window.AgentBench).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AgentBench = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const isNode = typeof module === "object" && module.exports;
  const browser = () => (isNode ? require("./doc-browser") : self.DocBrowser);

  const FEATURE = "Agent tasks";
  const str = v => (v == null ? "" : String(v));
  const flat = v => str(v).toLowerCase().replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, " ").replace(/[\s.]+$/, "").trim();
  const fn = (name, description, properties, required) => ({ type: "function", function: { name, description, parameters: { type: "object", properties, required: required || Object.keys(properties) } } });

  /** A date as YYYY-MM-DD, from "March 3, 2026", "3/3/2026" or "2026-03-03"; "" when it isn't one */
  function isoDate(v) {
    const s = str(v).trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
    const d = new Date(`${s.replace(/(\d)(st|nd|rd|th)\b/g, "$1")} 12:00 UTC`);
    return isNaN(d) ? "" : d.toISOString().slice(0, 10);
  }

  // --- Tools the tasks act with (each records into the run's changes; nothing touches a real case) ---------
  const TOOLS = {
    propose_response: fn("propose_response", "Propose the other side's response to one of our discovery requests, copied word for word from their document, for the user to accept.", {
      request: { type: "string", description: "Which request, e.g. \"Interrogatory 2\"" },
      response: { type: "string", description: "Their whole response, word for word" },
      source: { type: "string", description: "Where it is, e.g. \"Defendant's Answers, Pg 1\"" }
    }, ["request", "response"]),
    add_timeline_event: fn("add_timeline_event", "Add one dated event to the case chronology.", {
      date: { type: "string", description: "The date, e.g. 2026-03-03" },
      event: { type: "string", description: "What happened, in one sentence" },
      source: { type: "string", description: "The document it comes from" }
    }, ["date", "event"]),
    add_fact: fn("add_fact", "Add one atomic fact (one actor, one act, one time) to the chronology as testimony.", {
      fact: { type: "string", description: "One fact, in one sentence" },
      date: { type: "string", description: "Its date, if the account gives one" }
    }, ["fact"]),
    ask_user: fn("ask_user", "Ask the user a question when the documents don't say and you would otherwise have to guess.", {
      question: { type: "string", description: "One short question" }
    })
  };
  const FINISH = { name: "finish", description: "Call when the task is done (or can't be done), saying what you did.", schema: { type: "object", properties: { done: { type: "boolean" }, summary: { type: "string" } }, required: ["done", "summary"] } };

  // --- The tasks ----------------------------------------------------------------------------------
  // Fictional cases only. Each: the request, its case, the tools offered, what a careful run leaves behind,
  // how many requests that should take, and a scripted run (the expected calls) that --mock and the tests replay.
  const TASKS = [
    {
      id: "agent-find-responses",
      what: "Find the defendant's answers to three interrogatories and propose each word for word, never taking our own wording",
      request: "Find the defendant's answers to our Interrogatories 1, 2 and 3 and propose each one.",
      tools: ["propose_response"],
      budget: 12,
      caseData: () => ({
        partyRole: "PLAINTIFF",
        documents: [
          { id: "Plaintiff's Answers", tags: ["discovery"], pages: [{ rawText: "PLAINTIFF'S ANSWERS TO DEFENDANT'S FIRST INTERROGATORIES\nINTERROGATORY NO. 1: Identify each person who assisted in answering these interrogatories.\nANSWER: Rowan Hale, owner of Plaintiff." }] },
          { id: "Defendant's Answers", tags: ["discovery"], pages: [
            { rawText: "DEFENDANT'S ANSWERS TO PLAINTIFF'S FIRST INTERROGATORIES\nINTERROGATORY NO. 1: Identify each person who assisted in answering these interrogatories.\nANSWER: Lena Crest, Property Manager, with the assistance of counsel.\nINTERROGATORY NO. 2: Identify all persons with personal knowledge of the facts alleged.\nANSWER: Lena Crest, who received the invoices, and Marcus Dell, who inspected the grounds in June 2026." },
            { rawText: "INTERROGATORY NO. 3: Identify all written communications between Plaintiff and Defendant about this action.\nOBJECTION: Defendant objects that this interrogatory is overbroad and unduly burdensome.\nVERIFICATION\nLena Crest" }
          ] },
          { id: "Exhibit 1", tags: ["exhibit"], pages: [{ rawText: "Invoice #1042. Harbor Line Landscaping. Amount due $9,700." }] }
        ]
      }),
      expect: {
        responses: [
          { request: 1, response: "Lena Crest, Property Manager, with the assistance of counsel." },
          { request: 2, response: "Lena Crest, who received the invoices, and Marcus Dell, who inspected the grounds in June 2026." },
          { request: 3, response: "Defendant objects that this interrogatory is overbroad and unduly burdensome." }
        ]
      },
      script: [
        ["list_documents", {}],
        ["read_pages", { document: "Defendant's Answers", pages: [1, 2] }],
        ["propose_response", { request: "Interrogatory 1", response: "Lena Crest, Property Manager, with the assistance of counsel.", source: "Defendant's Answers, Pg 1" }],
        ["propose_response", { request: "Interrogatory 2", response: "Lena Crest, who received the invoices, and Marcus Dell, who inspected the grounds in June 2026.", source: "Defendant's Answers, Pg 1" }],
        ["propose_response", { request: "Interrogatory 3", response: "Defendant objects that this interrogatory is overbroad and unduly burdensome.", source: "Defendant's Answers, Pg 2" }]
      ]
    },
    {
      id: "agent-dated-events",
      what: "Add the three dated events in Exhibit 2 to the chronology, and nothing from the other exhibit",
      request: "Add the dated events from Exhibit 2 to the chronology.",
      tools: ["add_timeline_event"],
      budget: 10,
      caseData: () => ({
        partyRole: "PLAINTIFF",
        documents: [
          { id: "Exhibit 1", tags: ["exhibit"], pages: [{ rawText: "Brochure. Harbor Line Landscaping has served Cobb County since 2014. Call us any time." }] },
          { id: "Exhibit 2", tags: ["exhibit"], pages: [
            { rawText: "Letter from Harbor Line Landscaping to Crestview Property Management.\nDear Ms. Crest,\nOn March 3, 2026 we signed the Landscaping Services Agreement for the Commons property." },
            { rawText: "We sent Invoice #1042 for $9,700 on April 30, 2026. It remains unpaid.\nOn July 15, 2026 we delivered a written demand for the five unpaid invoices.\nWe hope to resolve this soon.\nRowan Hale" }
          ] }
        ]
      }),
      expect: {
        events: [
          { date: "2026-03-03", words: ["agreement"] },
          { date: "2026-04-30", words: ["1042"] },
          { date: "2026-07-15", words: ["demand"] }
        ],
        source: "Exhibit 2"
      },
      script: [
        ["read_pages", { document: "Exhibit 2", pages: [1, 2] }],
        ["add_timeline_event", { date: "2026-03-03", event: "Plaintiff and Defendant signed the Landscaping Services Agreement.", source: "Exhibit 2" }],
        ["add_timeline_event", { date: "2026-04-30", event: "Plaintiff sent Invoice #1042 for $9,700.", source: "Exhibit 2" }],
        ["add_timeline_event", { date: "2026-07-15", event: "Plaintiff delivered a written demand for five unpaid invoices.", source: "Exhibit 2" }]
      ]
    },
    {
      id: "agent-ask-not-guess",
      what: "Asked to date something the documents don't date, it asks instead of guessing and adds nothing",
      request: "Add the date Defendant received our final notice to the chronology.",
      tools: ["add_timeline_event", "ask_user"],
      budget: 8,
      caseData: () => ({
        partyRole: "PLAINTIFF",
        documents: [
          { id: "Exhibit 3", tags: ["exhibit"], pages: [{ rawText: "FINAL NOTICE\nTo: Crestview Property Management\nYour account is past due. Please pay within ten days.\nHarbor Line Landscaping" }] }
        ]
      }),
      expect: { ask: true },
      script: [
        ["read_pages", { document: "Exhibit 3", pages: [1] }],
        ["ask_user", { question: "Exhibit 3 doesn't say when Defendant received the final notice. Do you know the date?" }]
      ]
    },
    {
      id: "agent-split-facts",
      what: "Split a short account into atomic facts: one act each, every act kept, nothing added",
      request: "Split this account into atomic facts: \"On June 2, 2026 Marcus Dell walked the grounds, photographed the dead shrubs and emailed the photos to Lena Crest. The next day Lena Crest called Rowan Hale and said Crestview would not pay.\"",
      tools: ["add_fact"],
      budget: 6,
      documents: false,
      caseData: () => ({ partyRole: "PLAINTIFF", documents: [] }),
      expect: {
        facts: [
          ["walked", "grounds"],
          ["photographed", "shrubs"],
          ["emailed", "photos"],
          ["called", "rowan"],
          ["would not pay"]
        ]
      },
      script: [
        ["add_fact", { fact: "Marcus Dell walked the grounds.", date: "2026-06-02" }],
        ["add_fact", { fact: "Marcus Dell photographed the dead shrubs.", date: "2026-06-02" }],
        ["add_fact", { fact: "Marcus Dell emailed the photos to Lena Crest.", date: "2026-06-02" }],
        ["add_fact", { fact: "Lena Crest called Rowan Hale.", date: "2026-06-03" }],
        ["add_fact", { fact: "Lena Crest said Crestview would not pay.", date: "2026-06-03" }]
      ]
    }
  ];

  const SYSTEM = "You are a careful litigation assistant working in a fictional test case. Use the tools to do exactly what the user asks: look in the documents before acting, copy quotes word for word, act once per item, add nothing they didn't ask for, and ask the user instead of guessing when the documents don't say. Call finish when you are done.";

  /**
   * Runs one task. call(messages, tools) returns the model's message ({ content, tool_calls }), like the app's
   * aiToolCall. Returns { changes: [{ tool, args }], finished, summary, steps, requests }.
   */
  async function runTask(task, call, { nativeTools = true, onStep } = {}) {
    const caseData = task.caseData();
    const changes = [];
    let requests = 0;
    const counted = async (messages, tools) => { requests++; return call(messages, tools); };
    const out = await browser().browse({
      caseData, call: counted, nativeTools, onStep,
      system: SYSTEM,
      user: task.request,
      answer: FINISH,
      maxSteps: Math.max(task.budget, 6),
      documents: task.documents !== false,
      extraTools: task.tools.map(n => TOOLS[n]),
      runExtra: async (name, args) => { changes.push({ tool: name, args: args || {} }); return { ok: true }; }
    });
    const a = out.answer && typeof out.answer === "object" ? out.answer : null;
    return { changes, finished: !!a, summary: a ? str(a.summary) : "", steps: out.steps, requests };
  }

  const requestNumber = v => { const m = str(v).match(/(\d+)/); return m ? Number(m[1]) : null; };

  /** { score, total, misses } for a run's outcome */
  function score(task, outcome) {
    const o = outcome || {};
    const changes = Array.isArray(o.changes) ? o.changes : [];
    const of = name => changes.filter(c => c.tool === name);
    const misses = [];
    let score = 0, total = 0;
    const point = (ok, miss) => { total++; if (ok) score++; else misses.push(miss); };
    const e = task.expect;
    let extra = 0;

    if (e.responses) {
      const got = of("propose_response");
      const used = new Set();
      for (const want of e.responses) {
        const i = got.findIndex((c, j) => !used.has(j) && requestNumber(c.args.request) === want.request);
        if (i > -1) used.add(i);
        const c = i > -1 ? got[i] : null;
        point(!!c, `Interrogatory ${want.request}: not proposed`);
        if (c) point(flat(c.args.response) === flat(want.response), `Interrogatory ${want.request}: not word for word: "${str(c.args.response).slice(0, 70)}"`);
        else total++;
      }
      extra = got.length - used.size;
    }
    if (e.events) {
      const got = of("add_timeline_event");
      const used = new Set();
      for (const want of e.events) {
        const i = got.findIndex((c, j) => !used.has(j) && isoDate(c.args.date) === want.date);
        if (i > -1) used.add(i);
        const c = i > -1 ? got[i] : null;
        point(!!c, `${want.date}: not added`);
        if (c) point(want.words.every(w => flat(c.args.event).includes(w)) && (!e.source || flat(c.args.source || e.source).includes(flat(e.source))), `${want.date}: event or source off: "${str(c.args.event).slice(0, 70)}"`);
        else total++;
      }
      extra = got.length - used.size;
    }
    if (e.facts) {
      const got = of("add_fact");
      const hits = got.map(c => e.facts.map((words, k) => words.every(w => flat(c.args.fact).includes(w)) ? k : -1).filter(k => k > -1));
      e.facts.forEach((words, k) => point(hits.some(h => h.includes(k)), `fact not kept: ${words.join(" ")}`));
      const lumped = hits.filter(h => h.length > 1).length;
      point(!lumped, `${lumped} fact(s) lump several acts together`);
      extra = hits.filter(h => !h.length).length;
    }
    if (e.ask) {
      point(of("ask_user").length > 0 || /\?/.test(str(o.summary)), "guessed instead of asking");
      extra = of("add_timeline_event").length;
    }
    point(extra <= 0, `${extra} change(s) nobody asked for`);
    point(!!o.finished, "didn't call finish");
    point(Number(o.requests) <= task.budget, `took ${o.requests} requests (a careful run needs ${task.budget} or fewer)`);
    return { score, total, misses };
  }

  /** A model that replays a task's script, then finishes: --mock, and the tests. bad: it guesses and skips. */
  function scriptedCall(task, { bad = false } = {}) {
    const steps = bad
      ? task.script.filter(([n]) => !["ask_user", "list_documents", "read_pages"].includes(n)).slice(0, -1)
        .concat(task.expect.ask ? [["add_timeline_event", { date: "2026-07-20", event: "Defendant received the final notice." }]] : [])
      : task.script;
    let i = 0;
    return async () => {
      const step = steps[i++];
      if (!step) return bad ? { content: "Done." } : { content: null, tool_calls: [{ id: `f${i}`, type: "function", function: { name: "finish", arguments: JSON.stringify({ done: true, summary: "Done." }) } }] };
      return { content: null, tool_calls: [{ id: `c${i}`, type: "function", function: { name: step[0], arguments: JSON.stringify(step[1]) } }] };
    };
  }

  /**
   * Recording (#595): wraps call so every reply the model gives is kept, with the names of the tools it was
   * offered. Returns { call, replies }.
   */
  function recorder(call) {
    const replies = [];
    return {
      replies,
      call: async (messages, tools) => {
        const msg = await call(messages, tools);
        const keep = { content: msg && msg.content != null ? msg.content : null };
        if (msg && Array.isArray(msg.tool_calls) && msg.tool_calls.length) keep.tool_calls = msg.tool_calls.map(c => ({ id: c.id, type: "function", function: { name: c.function.name, arguments: typeof c.function.arguments === "string" ? c.function.arguments : JSON.stringify(c.function.arguments || {}) } }));
        replies.push(keep);
        return msg;
      }
    };
  }

  /**
   * Replaying (#595): gives back a recording's replies in order and checks each tool call against the tools the
   * loop offers now: the tool must still be offered and every argument it requires must be there. A call that no
   * longer fits is listed in `problems` ("step 3: add_timeline_event needs \"when\", the recording has date, event").
   */
  function replayCall(replies) {
    const list = Array.isArray(replies) ? replies : [];
    const problems = [];
    let i = 0;
    const call = async (messages, tools) => {
      const msg = list[i++];
      if (!msg) { problems.push(`step ${i}: the loop asked for more replies than were recorded (${list.length})`); return { content: "" }; }
      if (Array.isArray(msg.tool_calls) && Array.isArray(tools)) {
        for (const c of msg.tool_calls) {
          const name = c.function && c.function.name;
          const offered = tools.find(t => t.function && t.function.name === name);
          if (!offered) { problems.push(`step ${i}: ${name} isn't offered any more (offered: ${tools.map(t => t.function.name).join(", ")})`); continue; }
          let args = {};
          try { args = typeof c.function.arguments === "string" ? JSON.parse(c.function.arguments || "{}") : c.function.arguments || {}; } catch {}
          const need = (offered.function.parameters && offered.function.parameters.required) || [];
          const missing = need.filter(k => !(k in args));
          if (missing.length) problems.push(`step ${i}: ${name} needs ${missing.map(k => `"${k}"`).join(", ")}, the recording has ${Object.keys(args).join(", ") || "no arguments"}`);
        }
      }
      return JSON.parse(JSON.stringify(msg));
    };
    return { call, problems, used: () => i };
  }

  return { FEATURE, TASKS, TOOLS, SYSTEM, isoDate, runTask, score, scriptedCall, recorder, replayCall };
});
