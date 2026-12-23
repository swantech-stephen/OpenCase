// Reader bench (#1216): reads the sample papers in bench/readers/ with the text reader alone and with the
// model you run, and prints how many fields each got right, wrong and left out, and which to use per reader.
//   npm run bench:readers                                   text reader only
//   npm run bench:readers -- --model <id> [--provider lmstudio] [--base-url <url>]
//   npm run bench:readers -- --mock                         a stand-in model that answers right (for checking the bench)
// Results go to eval-results/reader-bench.json; open AI settings → Reader bench to keep the choices.
const fs = require("fs");
const path = require("path");
const AIProviders = require("../modules/ai-providers");
const ReaderBench = require("../modules/reader-bench");
const ModelJSON = require("../modules/model-json");

const root = path.join(__dirname, "..");
const M = n => require(path.join(root, "modules", n));
const mods = { PayStubs: M("pay-stubs"), RepairEstimates: M("repair-estimates"), UtilityBills: M("utility-bills"), LoanStatements: M("loan-statements"), NoticeReader: M("notice-reader"), LeaseTerms: M("lease-terms"), PaperSort: M("paper-sort"), Payments: M("payments"), OrderReader: M("order-reader"), AskAgain: M("ask-again"), ToCheck: M("to-check") };

function option(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
}
const MOCK = process.argv.includes("--mock");
const provider = option("provider", "lmstudio");
const model = option("model", "");
const settings = { model: model || (AIProviders.PROVIDERS[provider] || {}).defaultModel, baseUrl: option("base-url", "") };
const apiKey = process.env.SUPERSUIT_BENCH_API_KEY || process.env.OPENCASE_EVAL_API_KEY || "";

function papers() {
  const dir = path.join(root, "bench", "readers");
  return fs.readdirSync(dir).filter(f => f.endsWith(".json")).sort().flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
}

async function main() {
  const all = papers();
  let callModel = null;
  if (MOCK) {
    // Answers the paper's right answers, so the bench shows every field right with the model
    // A paper's start: its text, or its first page when it has pages
    const startOf = p => String(p.text || (p.pages || [])[0] || "").slice(0, 60);
    callModel = async ({ messages }) => {
      const body = messages.map(m => m.content).join("\n");
      const paper = all.find(p => startOf(p) && body.includes(startOf(p)));
      return { __bench: paper ? paper.expect : {} };
    };
  } else if (model) {
    callModel = async ({ messages, response_format }) => {
      const text = await AIProviders.callProvider({ provider, settings, apiKey, timeoutMs: 300000, payload: { messages, temperature: 0, ...(response_format ? { response_format } : {}) } });
      const parsed = ModelJSON.parse ? ModelJSON.parse(text) : JSON.parse(text);
      if (!parsed || typeof parsed !== "object") throw new Error("The reply wasn't JSON.");
      return parsed;
    };
  }
  const result = await ReaderBench.run({ papers: all, mods, callModel });
  const name = MOCK ? "a stand-in model" : model;
  process.stdout.write(ReaderBench.report(result, { model: name }) + "\n");
  const out = path.join(root, "eval-results");
  fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, "reader-bench.json");
  fs.writeFileSync(file, JSON.stringify({ model: name, provider: MOCK ? "" : provider, at: new Date().toISOString(), choices: ReaderBench.choices(result), ...result }, null, 2));
  process.stdout.write(`Saved to ${path.relative(root, file)}\n`);
}

main().catch(err => { console.error(err && err.message ? err.message : err); process.exit(1); });
