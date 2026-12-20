the tools in this folder are used to standardize any generated code.

`ai-eval.js` is the AI test bench (`npm run eval`): see docs/DEVELOPMENT.md, "AI test bench".

`reader-bench.js` is the Reader bench (`npm run bench:readers -- --model <id>`, or `--mock` for a stand-in model): it reads the sample papers in `bench/readers/` with the text reader and with your model, counts the fields each got right per reader, and saves `eval-results/reader-bench.json`, which AI settings → Reader bench shows so you can keep, per reader, which reading to use.