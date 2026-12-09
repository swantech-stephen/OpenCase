// Evaluates OpenCase's AI features against a real model (issue #97). Manual only: it never runs in CI and makes
// no AI calls unless you run it.
//
//   npm run eval                           LM Studio at http://localhost:1234/v1 with its loaded model
//   npm run eval -- --provider openai      a cloud provider; the key comes from OPENCASE_EVAL_API_KEY
//   npm run eval -- --model <id> --base-url <url> --runs 3 --only answer
//   npm run eval -- --mock                 no model: replies with the expected answers, to check the scoring
//
// Each task runs a feature's real pipeline (the same module code the app uses) on fictional fixtures with known
// right answers, scores what comes back and writes a Markdown report to eval-results/ (git-ignored).
const fs = require("fs");
const path = require("path");
const AIProviders = require("../modules/ai-providers");
const DocIngest = require("../modules/answer-ingest");
const DiscoveryIngest = require("../modules/discovery-ingest");
const ClerkDatesAI = require("../modules/clerk-dates-ai");
const DemoCases = require("../modules/demo-cases");
const CaseDocs = require("../modules/case-documents");
const { ANSWER_PAGES } = require("../test-fixtures/make-answer-pdf");
const { DISCOVERY_REQUESTS, INTERROGATORY_ANSWERS } = require("../test-fixtures/make-discovery-pdfs");
const { NOTICE_OF_HEARING, SCHEDULING_ORDER } = require("../test-fixtures/make-clerk-pdfs");

// --- Options ---------------------------------------------------------------------------------------
function option(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
}
const MOCK = process.argv.includes("--mock");
const provider = option("provider", process.env.OPENCASE_EVAL_PROVIDER || "lmstudio");
const settings = {
  model: option("model", process.env.OPENCASE_EVAL_MODEL || (AIProviders.PROVIDERS[provider] || {}).defaultModel),
  baseUrl: option("base-url", process.env.OPENCASE_EVAL_BASE_URL || ""),
};
const apiKey = process.env.OPENCASE_EVAL_API_KEY || "";
const runs = Math.max(1, Number(option("runs", 1)) || 1);
const only = option("only", "");

// --- Talking to the model --------------------------------------------------------------------------
/** The parsed JSON reply, from the model's text (code fences and stray text around the object are dropped) */
function parseJson(text) {
  const s = String(text || "").replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  try { return JSON.parse(s); } catch {}
  const start = s.indexOf("{");
  const end = s.lastIndexOf("}");
  if (start > -1 && end > start) return JSON.parse(s.slice(start, end + 1));
  throw new Error(`The reply isn't JSON: ${s.slice(0, 120)}`);
}

let calls = 0;
async function ask(messages, responseFormat, mockReply) {
  calls++;
  if (MOCK) return structuredClone(mockReply);
  const text = await AIProviders.callProvider({
    provider, settings, apiKey, timeoutMs: 300000,
    payload: { messages, temperature: 0.1, response_format: responseFormat },
  });
  return parseJson(text);
}

// --- Scoring helpers -------------------------------------------------------------------------------
/** { score, total, misses } comparing expected [key, value] pairs with a got(key) function */
function compare(expected, got) {
  const misses = [];
  for (const [key, want] of expected) {
    const have = got(key);
    if (have !== want) misses.push(`${key}: expected ${want}, got ${have ?? "nothing"}`);
  }
  return { score: expected.length - misses.length, total: expected.length, misses };
}
const pagesOf = (doc, sep = "\n") => doc.map((lines, i) => ({ page: i + 1, text: lines.join(sep) }));

// --- Tasks ---------------------------------------------------------------------------------------
// Each returns { score, total, misses, notes? }.
const TASKS = [
  {
    id: "answer-harbor",
    feature: "Read the answer",
    what: "Sample answer (test-fixtures): the status of each chronology item it responds to and its answer to each count",
    async run() {
      const timeline = [
        { date: "Mar 3, 2026", event: "Plaintiff and Defendant signed a Landscaping Services Agreement.", status: "Pending", response: "" },
        { date: "Apr 30, 2026", event: "Plaintiff issued Invoice #1042 for $9,700.", status: "Pending", response: "" },
        { date: "Jul 15, 2026", event: "Plaintiff sent a written demand for five unpaid invoices.", status: "Pending", response: "" },
        { date: "Jul 22, 2026", event: "Defendant emailed disputing the quality of the work.", status: "Pending", response: "" },
        { date: "Aug 1, 2026", event: "Defendant terminated the Agreement without 30 days' notice.", status: "Pending", response: "" },
      ];
      const counts = [
        { id: "cnt-1", title: "Breach of Contract (Unpaid Invoices)", description: "Defendant failed to pay five invoices.", answer: "" },
        { id: "cnt-2", title: "Breach of Contract (Termination)", description: "Defendant terminated without notice.", answer: "" },
      ];
      const expectedTimeline = [[1, "Admitted"], [2, "Denied"], [3, "Admitted"], [4, "Denied"], [5, "Objection"]];
      const expectedCounts = [[1, "Denied"], [2, "Denied"]];
      const mock = {
        timeline: expectedTimeline.map(([number, status]) => ({ number, status, quote: "", page: 1 })),
        counts: expectedCounts.map(([number, response]) => ({ number, response, defenses: [], quote: "", page: 2 })),
      };
      const result = await DocIngest.readAnswer({
        jurisdiction: "GA", pages: pagesOf(ANSWER_PAGES), timeline, counts, includeCounts: true,
        include: () => true, ask: (m, f) => ask(m, f, mock),
      });
      if (result.failures.length) throw result.failures[0].error;
      const t = compare(expectedTimeline, n => result.merged.timeline.find(e => e.number === n)?.status);
      const c = compare(expectedCounts, n => /^denied\b/i.test(result.merged.counts.find(e => e.number === n)?.response || "") ? "Denied" : result.merged.counts.find(e => e.number === n)?.response);
      const unverified = result.merged.timeline.filter(e => e.quote && e.quoteFound === false).length;
      return {
        score: t.score + c.score, total: t.total + c.total, misses: [...t.misses.map(m => `item ${m}`), ...c.misses.map(m => `count ${m}`)],
        notes: unverified ? `${unverified} quote(s) not found in the answer` : "",
      };
    },
  },
  {
    id: "answer-pigs",
    feature: "Read the answer",
    what: "Demo case Three Little Pigs: the defendant's admissions and denials of the plaintiffs' chronology",
    async run() {
      const data = structuredClone(DemoCases.DEMO_CASES.pigs.data);
      const answer = CaseDocs.answer(data);
      const ours = item => item.servedBy !== "DEFENDANT";
      const include = (item) => ours(item);
      // The answer admits ¶3 (straw house) and ¶5 (knocked and asked to be let in), denies ¶6 (blew it down)
      const expected = [[1, "Admitted"], [2, "Admitted"], [3, "Denied"]];
      const mock = { timeline: expected.map(([number, status]) => ({ number, status, quote: "", page: 1 })), counts: [] };
      const result = await DocIngest.readAnswer({
        jurisdiction: data.caseInfo.jurisdiction, pages: DocIngest.answerPages(answer),
        timeline: data.timeline, counts: data.counts, includeCounts: false, include, ask: (m, f) => ask(m, f, mock),
      });
      if (result.failures.length) throw result.failures[0].error;
      return compare(expected, n => result.merged.timeline.find(e => e.number === n)?.status);
    },
  },
  {
    id: "discovery-requests",
    feature: "Ingest discovery",
    what: "Sample discovery requests (test-fixtures): how many interrogatories, requests for production and requests for admission",
    async run() {
      const expected = [["interrogatory", 3], ["rfp", 2], ["admission", 2]];
      const mock = { extractedItems: expected.flatMap(([kind, n]) => Array.from({ length: n }, (_, i) => ({ kind, promptText: `${kind} ${i + 1}`, responseText: "", admissionStatus: "Pending" }))) };
      const items = await DiscoveryIngest.ingestDiscoveryFile({ rawText: pagesOf(DISCOVERY_REQUESTS, " ").map(p => p.text).join("\n\n"), fetchAI: p => ask(p.messages, p.response_format, mock) });
      const countOf = kind => items.filter(i => i.kind === kind).length;
      const r = compare(expected, countOf);
      const answered = items.filter(i => String(i.responseText || "").trim()).length;
      if (answered) { r.misses.push(`${answered} request(s) given a response, but none was served`); r.score = Math.max(0, r.score - 1); }
      return r;
    },
  },
  {
    id: "discovery-answers",
    feature: "Ingest discovery",
    what: "Sample interrogatory answers (test-fixtures): three answers found, the third an objection",
    async run() {
      const mock = { extractedItems: [
        { kind: "interrogatory", promptText: "1", responseText: "Answer.", admissionStatus: "Pending" },
        { kind: "interrogatory", promptText: "2", responseText: "Answer.", admissionStatus: "Pending" },
        { kind: "interrogatory", promptText: "3", responseText: "Plaintiff objects to this interrogatory.", admissionStatus: "Objected" },
      ] };
      const items = await DiscoveryIngest.ingestDiscoveryFile({ rawText: pagesOf(INTERROGATORY_ANSWERS, " ").map(p => p.text).join("\n\n"), fetchAI: p => ask(p.messages, p.response_format, mock) });
      const rogs = items.filter(i => i.kind === "interrogatory");
      return compare([["interrogatories", 3], ["with a response", 3], ["objection is third", true]], key => ({
        "interrogatories": rogs.length,
        "with a response": rogs.filter(i => String(i.responseText || "").trim()).length,
        "objection is third": /object/i.test(rogs[2]?.responseText || "") || rogs[2]?.admissionStatus === "Objected",
      })[key]);
    },
  },
  ...[["clerk-notice", "Notice of hearing", NOTICE_OF_HEARING, [["2026-10-20", "Hearing"], ["2026-10-06", "Deadline"]]],
      ["clerk-scheduling", "Scheduling order", SCHEDULING_ORDER, [["2026-11-03"], ["2026-11-17"], ["2027-03-31"], ["2027-04-30"], ["2027-05-20"], ["2027-06-07", "Trial"]]]]
    .map(([id, name, doc, expected]) => ({
      id,
      feature: "Find clerk dates",
      what: `${name} (test-fixtures): every date in it, with the right type where it matters`,
      async run() {
        const pages = pagesOf(doc, " ");
        let aiOnly = null;
        const mock = { docType: name, events: expected.map(([date, type]) => ({ date, type: type || "Deadline", title: type || "Deadline", quote: "", page: 1 })) };
        const result = await ClerkDatesAI.readDates({
          pages, docName: `${name}.pdf`,
          ask: async (m, f) => { const raw = await ask(m, f, mock); aiOnly = ClerkDatesAI.normalizeResult(raw, pages); return raw; },
        });
        if (result.failures.length) throw result.failures[0].error;
        const r = compare(expected.map(([date, type]) => [date, type || "found"]), date => {
          const e = result.events.find(ev => ev.date === date);
          if (!e) return undefined;
          return expected.find(x => x[0] === date)[1] ? e.type : "found";
        });
        const modelFound = aiOnly ? expected.filter(([date]) => aiOnly.events.some(e => e.date === date)).length : 0;
        r.notes = `the model alone found ${modelFound} of ${expected.length} dates (the app also uses its own date rules)`;
        return r;
      },
    })),
];

// --- Running and the report ------------------------------------------------------------------------
async function main() {
  const tasks = TASKS.filter(t => !only || t.id.startsWith(only) || t.feature.toLowerCase().includes(only.toLowerCase()));
  const label = MOCK ? "mock (expected answers, no model)" : `${provider} · ${settings.model || "default model"}${settings.baseUrl ? ` · ${settings.baseUrl}` : ""}`;
  console.log(`OpenCase AI eval: ${label}, ${tasks.length} task(s), ${runs} run(s) each\n`);
  if (!MOCK && AIProviders.PROVIDERS[provider]?.needsKey && !apiKey) {
    console.error(`${provider} needs a key: set OPENCASE_EVAL_API_KEY.`);
    process.exit(1);
  }

  const rows = [];
  for (const task of tasks) {
    for (let r = 1; r <= runs; r++) {
      const started = Date.now();
      calls = 0;
      let out;
      try { out = await task.run(); } catch (err) { out = { score: 0, total: 1, misses: [`error: ${err.message}`] }; }
      const row = { ...task, run: r, ...out, seconds: (Date.now() - started) / 1000, calls };
      rows.push(row);
      console.log(`${row.score === row.total ? "PASS" : "MISS"} ${task.id}${runs > 1 ? ` #${r}` : ""}: ${row.score}/${row.total} in ${row.seconds.toFixed(1)}s${row.misses.length ? `\n     ${row.misses.join("\n     ")}` : ""}${row.notes ? `\n     (${row.notes})` : ""}`);
    }
  }

  const score = rows.reduce((n, r) => n + r.score, 0);
  const total = rows.reduce((n, r) => n + r.total, 0);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const report = [
    `# OpenCase AI eval, ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
    "",
    `Model: ${label}. Overall: **${score}/${total}** (${Math.round((100 * score) / Math.max(1, total))}%).`,
    "",
    "| Task | Feature | Run | Score | Time | Calls | Misses |",
    "|---|---|---|---|---|---|---|",
    ...rows.map(r => `| ${r.id} | ${r.feature} | ${r.run} | ${r.score}/${r.total} | ${r.seconds.toFixed(1)}s | ${r.calls} | ${[...r.misses, r.notes].filter(Boolean).join("; ").replace(/\|/g, "\\|") || "none"} |`),
    "",
    "## What each task checks",
    "",
    ...tasks.map(t => `- **${t.id}**: ${t.what}.`),
    "",
  ].join("\n");
  const dir = path.join(__dirname, "..", "eval-results");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `eval-${stamp}.md`);
  fs.writeFileSync(file, report);
  console.log(`\nOverall ${score}/${total}. Report: ${path.relative(process.cwd(), file)}`);
}

main().catch(err => { console.error(err); process.exit(1); });
