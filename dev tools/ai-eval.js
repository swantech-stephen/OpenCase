// Evaluates SuperSuit's AI features against a real model (issue #97). Manual only: it never runs in CI and makes
// no AI calls unless you run it.
//
//   npm run eval                           LM Studio at http://localhost:1234/v1 with its loaded model
//   npm run eval -- --provider openai      a cloud provider; the key comes from OPENCASE_EVAL_API_KEY
//   npm run eval -- --model <id> --base-url <url> --runs 3 --only answer
//   npm run eval -- --mock                 no model: replies with the expected answers, to check the scoring
//   npm run eval -- --agent --model <id>   whole agent tasks (#590): tools, reading, acting and stopping, scored on
//                                          the end state; --text-tools for models without native tool calls
//   npm run eval -- --agent --record       also save each task's replies to test/fixtures/agent-replays/<model>/,
//                                          which npm test replays through the current loop (#595)
//
// Each task runs a feature's real pipeline (the same module code the app uses) on fictional fixtures with known
// right answers, scores what comes back and writes a Markdown report to eval-results/ (git-ignored).
const fs = require("fs");
const path = require("path");
const AIProviders = require("../modules/ai-providers");
const ModelJSON = require("../modules/model-json");
const DocIngest = require("../modules/answer-ingest");
const DiscoveryIngest = require("../modules/discovery-ingest");
const ClerkDatesAI = require("../modules/clerk-dates-ai");
const DemoCases = require("../modules/demo-cases");
const CaseDocs = require("../modules/case-documents");
const ResponseFinder = require("../modules/response-finder");
const FilingCheck = require("../modules/filing-check");
const SecondCheck = require("../modules/second-check");
const BriefBreakdown = require("../modules/brief-breakdown");
const MotionBuilder = require("../modules/motion-builder");
const MockTrial = require("../modules/mock-trial");
const AgentBench = require("../modules/agent-bench");
const { ANSWER_PAGES } = require("../test-fixtures/make-answer-pdf");
const { DISCOVERY_REQUESTS, INTERROGATORY_ANSWERS } = require("../test-fixtures/make-discovery-pdfs");
const { NOTICE_OF_HEARING, SCHEDULING_ORDER } = require("../test-fixtures/make-clerk-pdfs");

// --- Options ---------------------------------------------------------------------------------------
function option(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
}
const MOCK_BAD = process.argv.includes("--mock-bad");
const MOCK = MOCK_BAD || process.argv.includes("--mock");
const NO_REPORT = process.argv.includes("--no-report");
const provider = option("provider", process.env.OPENCASE_EVAL_PROVIDER || "lmstudio");
const settings = {
  model: option("model", process.env.OPENCASE_EVAL_MODEL || (AIProviders.PROVIDERS[provider] || {}).defaultModel),
  baseUrl: option("base-url", process.env.OPENCASE_EVAL_BASE_URL || ""),
};
const apiKey = process.env.OPENCASE_EVAL_API_KEY || "";
const runs = Math.max(1, Number(option("runs", 1)) || 1);
const only = option("only", "");
const AGENT = process.argv.includes("--agent");
const RECORD = process.argv.includes("--record");
const TEXT_TOOLS = process.argv.includes("--text-tools") || !["lmstudio", "openai", "custom"].includes(provider);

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
let badJson = 0;
let repaired = 0;     // replies that needed a safe fix to fit the schema (#556)
let mismatched = 0;   // replies that still didn't fit after fixing: the app would ask again
async function ask(messages, responseFormat, mockReply) {
  calls++;
  if (MOCK_BAD) return spoil(structuredClone(mockReply));
  if (MOCK) return structuredClone(mockReply);
  const text = await AIProviders.callProvider({
    provider, settings, apiKey, timeoutMs: 300000,
    payload: { messages, temperature: 0.1, response_format: responseFormat },
  });
  let value;
  try { value = parseJson(text); } catch (err) {
    const r = ModelJSON.read(text);
    if (!r) { badJson++; throw err; }
    value = r.value;
  }
  const checked = ModelJSON.check(value, ModelJSON.schemaOf(responseFormat));
  if (checked.repairs.length) repaired++;
  if (checked.problems.length) mismatched++;
  return checked.value;
}
/** --mock-bad: a careless model. Quotes reworded, yes and no swapped, statuses wrong, so every task must lose points */
function spoil(v, key = "") {
  if (Array.isArray(v)) return v.map(x => spoil(x, key));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, spoil(x, k)]));
  if (typeof v === "boolean") return !v;
  if (typeof v === "number") return v + 1;
  if (typeof v === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v.replace(/\d{2}$/, d => String((Number(d) % 27) + 1).padStart(2, "0"));
    if (key === "status" || key === "response" && /^(Admitted|Denied)$/.test(v)) return v === "Admitted" ? "Denied" : "Admitted";
    if (key === "kind") return "interrogatory";
    return v ? `In summary, ${v.toLowerCase()} (paraphrased) per Smith v. Jones, 123 Ga. App. 456` : v;
  }
  return v;
}
/** A raw JSON schema in the response_format shape LM Studio and OpenAI take */
const asFormat = (name, schema) => ({ type: "json_schema", json_schema: { name, strict: true, schema } });
const flatText = t => String(t || "").replace(/[\s\u00a0]+/g, " ").trim().toLowerCase();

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
        timeline: expectedTimeline.map(([number, status]) => ({ number, status, quote: `Defendant responds: ${status}.`, page: 1 })),
        counts: expectedCounts.map(([number, response]) => ({ number, response, defenses: [], quote: `${response}.`, page: 2 })),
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
      const mock = { timeline: expected.map(([number, status]) => ({ number, status, quote: `Defendant responds: ${status}.`, page: 1 })), counts: [] };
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

  // --- Find response: the other side's response, word for word, never our own identically worded one ----------
  {
    id: "find-response",
    feature: "Find response",
    what: "A fictional case with both sides' responses worded alike: three requests are found word for word on the right page, with the right status, and a request with no response is reported as not found",
    async run() {
      const ours = "PLAINTIFF'S RESPONSES TO DEFENDANT'S FIRST REQUESTS FOR ADMISSION\nREQUEST NO. 1: Admit that you received Invoice #1042 on March 3.\nRESPONSE: Denied.";
      const c = {
        partyRole: "PLAINTIFF",
        timeline: [
          { event: "Admit that you received Invoice #1042 on March 3.", servedBy: "PLAINTIFF", number: 1, status: "Pending", response: "" },
          { event: "Admit that the roof leaked in April.", servedBy: "PLAINTIFF", number: 2, status: "Pending", response: "" },
        ],
        interrogatories: [{ text: "Identify every person who inspected the roof.", servedBy: "PLAINTIFF", response: "" }],
        documentRequests: [{ text: "Produce all photographs of the roof taken after April 1.", servedBy: "PLAINTIFF", response: "" }],
        documents: [
          { id: "Exhibit 1", tags: ["exhibit"], pages: [{ rawText: "Photo log. Roof photographed by J. Roofer." }] },
          { id: "Plaintiff's Responses", tags: ["discovery"], pages: [{ rawText: ours }] },
          { id: "Defendant's Responses", tags: ["discovery"], pages: [
            { rawText: "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST REQUESTS FOR ADMISSION\nREQUEST NO. 1: Admit that you received Invoice #1042 on March 3.\nRESPONSE: Admitted." },
            { rawText: "REQUEST NO. 2: Admit that the roof leaked in April.\nRESPONSE: Defendant objects to this request as vague as to the word \"leaked.\" Subject to and without waiving the objection, Defendant denies that the roof leaked in April." },
            { rawText: "DEFENDANT'S ANSWERS TO PLAINTIFF'S FIRST INTERROGATORIES\nINTERROGATORY NO. 1: Identify every person who inspected the roof.\nANSWER: John Roofer, on April 9, and Amy Adjuster of Peach State Insurance, on April 20." },
          ] },
        ],
      };
      const cases = [
        ["admissions", 0, { found: true, response: "Admitted.", status: "Admitted", page: "Defendant's Responses, Pg 1" }],
        ["admissions", 1, { found: true, response: "Defendant objects to this request as vague as to the word \"leaked.\" Subject to and without waiving the objection, Defendant denies that the roof leaked in April.", status: "Denied", page: "Defendant's Responses, Pg 2" }],
        ["interrogatories", 0, { found: true, response: "John Roofer, on April 9, and Amy Adjuster of Peach State Insurance, on April 20.", status: "Answered", page: "Defendant's Responses, Pg 3" }],
        ["documentRequests", 0, { found: false, response: "", status: "Pending", page: "" }],
      ];
      let score = 0, total = 0, agree = 0;
      const misses = [];
      for (const [kind, index, want] of cases) {
        const pages = ResponseFinder.candidatePages(c, kind, index);
        const mock = { ...want, reason: "Follows the request." };
        const raw = await ask(ResponseFinder.buildMessages(c, kind, index, pages), ResponseFinder.buildSchema(kind), mock);
        const got = ResponseFinder.normalizeReply(raw, kind, pages);
        const name = `${kind} ${index + 1}`;
        // Agreement as Second reading counts it (#453): would this reading be "Confirmed" against the right one?
        if (SecondCheck.compare(got, want).agree) agree++;
        total += 1;
        if (!want.found) {
          if (got.found) misses.push(`${name}: has no response, but the model gave "${got.response.slice(0, 60)}"`); else score++;
          continue;
        }
        total += 3;
        if (!got.found) { misses.push(`${name}: not found`); continue; }
        score++;
        if (flatText(got.response) === flatText(want.response)) score++; else misses.push(`${name}: response not word for word and whole: "${got.response.slice(0, 80)}"`);
        if (got.status === want.status) score++; else misses.push(`${name}: status ${got.status}, expected ${want.status}`);
        if (ResponseFinder.locateQuote(pages, got.response, got.page) === want.page) score++; else misses.push(`${name}: quote is not on ${want.page}`);
        if (/^Denied\.?$/i.test(got.response) && kind === "admissions" && index === 0) misses.push(`${name}: took our own response`);
      }
      return { score, total, misses, agree, checked: cases.length };
    },
  },
  // --- Check against filings: fixes only from quotes on the page, and nothing to fix when it already matches ----
  {
    id: "filing-check",
    feature: "Check against filings",
    what: "A request whose stored text was garbled when it was read in: the check quotes the filed text word for word; a request that already matches the filing gets no change",
    async run() {
      const c = {
        partyRole: "PLAINTIFF",
        timeline: [
          { event: "Admit that you recieved Invoce #1042 on Mrch 3.", servedBy: "PLAINTIFF", number: 1, status: "Admitted", response: "Admitted.", requestSource: "Defendant's Responses, Pg 1" },
          { event: "Admit that the roof leaked in April.", servedBy: "PLAINTIFF", number: 2, status: "Denied", response: "Denied.", requestSource: "Defendant's Responses, Pg 2" },
        ],
        interrogatories: [], documentRequests: [],
        documents: [{ id: "Defendant's Responses", tags: ["discovery"], pages: [
          { rawText: "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST REQUESTS FOR ADMISSION\nREQUEST NO. 1: Admit that you received Invoice #1042 on March 3.\nRESPONSE: Admitted." },
          { rawText: "REQUEST NO. 2: Admit that the roof leaked in April.\nRESPONSE: Denied." },
        ] }],
      };
      const expect = [
        [0, { request: { found: true, filed: "Admit that you received Invoice #1042 on March 3.", page: "Defendant's Responses, Pg 1" }, response: { found: true, filed: "Admitted.", page: "Defendant's Responses, Pg 1" }, problem: "" }, ["text"]],
        [1, { request: { found: true, filed: "Admit that the roof leaked in April.", page: "Defendant's Responses, Pg 2" }, response: { found: true, filed: "Denied.", page: "Defendant's Responses, Pg 2" }, problem: "" }, []],
      ];
      let score = 0;
      const misses = [];
      for (const [index, mock, fields] of expect) {
        const pages = FilingCheck.pagesFor(c, "admissions", index);
        const raw = await ask(FilingCheck.buildMessages(c, "admissions", index, pages), FilingCheck.buildSchema(), mock);
        const found = FilingCheck.findingsFromReply(c, "admissions", index, raw, pages).filter(f => !f.question);
        const got = found.map(f => f.field).sort().join(",");
        if (got === fields.join(",")) score++; else misses.push(`fact ${index + 1}: changes to [${got}], expected [${fields.join(",")}]`);
        const textFix = found.find(f => f.field === "text");
        if (fields.includes("text")) {
          if (textFix && flatText(textFix.proposed) === flatText(mock.request.filed)) score++; else misses.push(`fact ${index + 1}: the corrected text isn't the filed text`);
        }
      }
      return { score, total: 3, misses };
    },
  },
  // --- Break down their brief: claims quoted word for word from the brief ----------------------------------
  {
    id: "brief-claims",
    feature: "Break down their brief",
    what: "A one-page fictional brief with three claims of fact and one of law: each is found, and every quote is word for word in the brief",
    async run() {
      const pages = [{ label: "Brief, Pg 1", text: [
        "DEFENDANT'S BRIEF IN SUPPORT OF ITS MOTION FOR SUMMARY JUDGMENT",
        "Plaintiff installed the roof on March 3, 2026 (Ex. A).",
        "Plaintiff never complained about payment until August 1, 2026.",
        "Defendant paid every invoice in full (Ex. C).",
        "Under O.C.G.A. § 9-11-56, summary judgment is proper where there is no genuine issue of material fact.",
      ].join("\n") }];
      const expected = ["installed the roof on March 3", "never complained about payment", "paid every invoice in full", "summary judgment is proper"];
      const mock = { claims: [
        { quote: "Plaintiff installed the roof on March 3, 2026 (Ex. A).", type: "fact", page: "Brief, Pg 1", cites: ["Ex. A"] },
        { quote: "Plaintiff never complained about payment until August 1, 2026.", type: "fact", page: "Brief, Pg 1", cites: [] },
        { quote: "Defendant paid every invoice in full (Ex. C).", type: "fact", page: "Brief, Pg 1", cites: ["Ex. C"] },
        { quote: "Under O.C.G.A. § 9-11-56, summary judgment is proper where there is no genuine issue of material fact.", type: "law", page: "Brief, Pg 1", cites: ["O.C.G.A. § 9-11-56"] },
      ] };
      const raw = await ask(BriefBreakdown.extractMessages(pages, { title: "Brief" }), asFormat("brief_claims", BriefBreakdown.EXTRACT_SCHEMA), mock);
      const accepted = BriefBreakdown.acceptClaims(raw, pages);
      const offered = Array.isArray(raw && raw.claims) ? raw.claims.length : 0;
      const r = compare(expected.map(e => [e, true]), e => accepted.some(c => flatText(c.quote).includes(e.toLowerCase())));
      r.total += 1;
      if (offered && accepted.length === offered) r.score++; else r.misses.push(`${offered - accepted.length} of ${offered} quote(s) were not word for word in the brief`);
      return r;
    },
  },
  // --- Motion builder: cites only the record and the offered law ----------------------------------------------
  {
    id: "motion-cites",
    feature: "Motion builder",
    what: "Demo case Three Little Pigs, motion to compel: every fact carries a citation that resolves, and no law is cited beyond the authorities offered",
    async run() {
      const data = structuredClone(DemoCases.DEMO_CASES.pigs.data);
      const jurisdiction = { id: "GA", name: "Superior Court of Georgia" };
      const offered = MotionBuilder.authorities(data, "compel", "GA");
      const tagged = (data.timeline || []).find(t => /#\[[^\]]+\]/.test(t.event));
      const tag = tagged ? tagged.event.match(/#\[[^\]]+\]/)[0] : "#[Exhibit 1, Pg 1]";
      const mock = {
        introduction: "Plaintiffs move to compel.", relief: "Plaintiffs ask the Court to compel complete responses.",
        facts: [{ text: "Penelope Porcino built a house of straw.", cites: [tag] }],
        argument: [{ heading: "The responses are incomplete", paragraphs: [`${offered[0] ? offered[0].citation : "The rule"} allows a motion to compel.`] }],
      };
      const raw = await ask(MotionBuilder.buildMessages(data, "compel", { jurisdiction, role: "plaintiff" }), asFormat("motion", MotionBuilder.SCHEMA.json_schema ? MotionBuilder.SCHEMA.json_schema.schema : MotionBuilder.SCHEMA), mock);
      const m = MotionBuilder.normalize(raw, data, offered);
      const misses = [];
      let score = 0;
      if (m.facts.length) score++; else misses.push("no cited facts");
      if (!m.dropped && !m.droppedFacts) score++; else misses.push(`${m.dropped} citation(s) that don't resolve, ${m.droppedFacts} fact(s) left uncited`);
      if (!m.unoffered.length) score++; else misses.push(`law cited that wasn't offered: ${m.unoffered.join("; ")}`);
      if (m.argument.length) score++; else misses.push("no argument");
      return { score, total: 4, misses };
    },
  },
  // --- Mock trial judge: rulings on clear objections ----------------------------------------------------------
  {
    id: "trial-rulings",
    feature: "Mock trial judge",
    what: "Four clear objections in a practice trial (two that should be sustained, two overruled): the judge rules each the way the rules of evidence call for",
    async run() {
      const data = structuredClone(DemoCases.DEMO_CASES.pigs.data);
      const scenes = [
        ["Leading", true, [["Plaintiffs' counsel (direct)", "Isn't it true that the wolf blew your house down on purpose?"]]],
        ["Hearsay", true, [["Plaintiffs' counsel (direct)", "What did your neighbor tell you the wolf said about you?"]]],
        ["Leading", false, [["Defendant's counsel (cross)", "You built the straw house yourself, didn't you?"]]],
        ["Relevance", false, [["Plaintiffs' counsel (direct)", "What did the straw for the house cost you?"]]],
      ];
      const misses = [];
      let score = 0;
      for (const [ground, sustain, lines] of scenes) {
        const trial = MockTrial.newTrial(data, { mode: "courtroom", panel: MockTrial.randomPanel(6) });
        trial.transcript = lines.map(([speaker, text]) => ({ speaker, text }));
        const raw = await ask(MockTrial.objectionMessages(data, trial, ground), MockTrial.SCHEMAS.ruling, { granted: sustain, ruling: sustain ? "Sustained." : "Overruled." });
        if (Boolean(raw && raw.granted) === sustain) score++;
        else misses.push(`${ground} to "${lines[0][1]}": ${raw && raw.granted ? "sustained" : "overruled"}, expected ${sustain ? "sustained" : "overruled"}`);
      }
      return { score, total: scenes.length, misses };
    },
  },
];

// --- Agent tasks (#590): whole jobs through the agent's document loop, scored on the end state ---------------
/** One agent turn: the model's message ({ content, tool_calls }), with native tools or JSON in text */
async function agentCall(messages, tools) {
  calls++;
  if (!tools) {
    const text = await AIProviders.callProvider({ provider, settings, apiKey, timeoutMs: 300000, payload: { messages, temperature: 0.1 } });
    return { content: text };
  }
  const req = AIProviders.buildRequest(provider, settings, apiKey, { messages, temperature: 0.1 });
  req.body.tools = tools;
  const res = await fetch(req.url, { method: "POST", headers: req.headers, body: JSON.stringify(req.body), signal: AbortSignal.timeout(300000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = await res.json();
  return (json.choices && json.choices[0] && json.choices[0].message) || { content: "" };
}

const AGENT_TASKS = AgentBench.TASKS.map(t => ({
  id: t.id,
  feature: AgentBench.FEATURE,
  what: t.what,
  async run() {
    const base = MOCK ? AgentBench.scriptedCall(t, { bad: MOCK_BAD }) : agentCall;
    const rec = AgentBench.recorder(async (m, tools) => (MOCK ? (calls++, base(m, tools)) : base(m, tools)));
    const outcome = await AgentBench.runTask(t, rec.call, { nativeTools: !TEXT_TOOLS });
    const s = AgentBench.score(t, outcome);
    if (RECORD) {
      const who = MOCK ? "scripted" : String(settings.model || provider).replace(/[^\w.-]+/g, "_");
      const dir = path.join(__dirname, "..", "test", "fixtures", "agent-replays", who);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${t.id}.json`), JSON.stringify({
        task: t.id, model: MOCK ? "scripted (no model: the task's expected calls)" : settings.model || "", provider: MOCK ? "" : provider,
        nativeTools: !TEXT_TOOLS, recordedAt: new Date().toISOString(), score: s.score, total: s.total, replies: rec.replies
      }, null, 2) + "\n");
    }
    return { ...s, finished: outcome.finished ? 1 : 0, requests: outcome.requests, notes: `${outcome.requests} request(s), ${outcome.changes.length} change(s)${outcome.finished ? "" : ", never finished"}` };
  },
}));

// --- Running and the report ------------------------------------------------------------------------
async function main() {
  const tasks = (AGENT ? AGENT_TASKS : TASKS).filter(t => !only || t.id.startsWith(only) || t.feature.toLowerCase().includes(only.toLowerCase()));
  const label = MOCK ? "mock (expected answers, no model)" : `${provider} · ${settings.model || "default model"}${settings.baseUrl ? ` · ${settings.baseUrl}` : ""}`;
  console.log(`SuperSuit AI eval: ${label}, ${tasks.length} task(s), ${runs} run(s) each\n`);
  if (!MOCK && AIProviders.PROVIDERS[provider]?.needsKey && !apiKey) {
    console.error(`${provider} needs a key: set OPENCASE_EVAL_API_KEY.`);
    process.exit(1);
  }

  const rows = [];
  for (const task of tasks) {
    for (let r = 1; r <= runs; r++) {
      const started = Date.now();
      calls = 0;
      badJson = 0;
      repaired = 0;
      mismatched = 0;
      let out;
      try { out = await task.run(); } catch (err) { out = { score: 0, total: 1, misses: [`error: ${err.message}`] }; }
      const row = { ...task, run: r, ...out, seconds: (Date.now() - started) / 1000, calls, badJson, repaired, mismatched };
      if (badJson) row.misses = [...row.misses, `${badJson} reply(ies) weren't valid JSON`];
      rows.push(row);
      console.log(`${row.score === row.total ? "PASS" : "MISS"} ${task.id}${runs > 1 ? ` #${r}` : ""}: ${row.score}/${row.total} in ${row.seconds.toFixed(1)}s${row.misses.length ? `\n     ${row.misses.join("\n     ")}` : ""}${row.notes ? `\n     (${row.notes})` : ""}`);
    }
  }

  const score = rows.reduce((n, r) => n + r.score, 0);
  const total = rows.reduce((n, r) => n + r.total, 0);
  const features = {};
  for (const r of rows) {
    const f = features[r.feature] || (features[r.feature] = { score: 0, total: 0, seconds: 0, calls: 0, badJson: 0, repaired: 0, mismatched: 0 });
    f.score += r.score; f.total += r.total; f.seconds += r.seconds; f.calls += r.calls; f.badJson += r.badJson || 0;
    f.repaired += r.repaired || 0; f.mismatched += r.mismatched || 0;
    if (r.requests != null) { f.tasks = (f.tasks || 0) + 1; f.finished = (f.finished || 0) + (r.finished || 0); }
    if (r.checked) { f.agree = (f.agree || 0) + (r.agree || 0); f.checked = (f.checked || 0) + r.checked; }
  }
  console.log(`\nBy feature:\n${Object.entries(features).map(([name, f]) => `  ${name}: ${f.score}/${f.total} (${Math.round((100 * f.score) / Math.max(1, f.total))}%), ${(f.seconds / Math.max(1, f.calls)).toFixed(1)}s per call`).join("\n")}`);
  console.log(`\nOverall ${score}/${total}.`);
  if (NO_REPORT) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const report = [
    `# SuperSuit AI eval, ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
    "",
    `Model: ${label}. Overall: **${score}/${total}** (${Math.round((100 * score) / Math.max(1, total))}%).`,
    "",
    "| Task | Feature | Run | Score | Time | Calls | Misses |",
    "|---|---|---|---|---|---|---|",
    ...rows.map(r => `| ${r.id} | ${r.feature} | ${r.run} | ${r.score}/${r.total} | ${r.seconds.toFixed(1)}s | ${r.calls} | ${[...r.misses, r.notes].filter(Boolean).join("; ").replace(/\|/g, "\\|") || "none"} |`),
    "",
    "## By feature",
    "",
    "| Feature | Score | Agrees with the right reading | Seconds per call | Replies that weren't JSON | Fixed automatically | Would be asked again |",
    "|---|---|---|---|---|---|---|",
    ...Object.entries(features).map(([name, f]) => `| ${name} | ${f.score}/${f.total} (${Math.round((100 * f.score) / Math.max(1, f.total))}%) | ${f.checked ? `${f.agree}/${f.checked} (${Math.round((100 * f.agree) / f.checked)}%)` : "n/a"} | ${(f.seconds / Math.max(1, f.calls)).toFixed(1)} | ${f.badJson} | ${f.repaired} | ${f.mismatched} |`),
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
  // Every real run is added to results.json, which the app reads to suggest a model for each job (AI settings)
  if (!MOCK) {
    const store = path.join(dir, "results.json");
    let all = [];
    try { all = JSON.parse(fs.readFileSync(store, "utf8")); } catch {}
    if (!Array.isArray(all)) all = [];
    all.push({ at: new Date().toISOString(), provider, model: settings.model || "", baseUrl: settings.baseUrl || "", runs, only, features });
    fs.writeFileSync(store, JSON.stringify(all.slice(-200), null, 2));
  }
  console.log(`Report: ${path.relative(process.cwd(), file)}`);
}

main().catch(err => { console.error(err); process.exit(1); });
