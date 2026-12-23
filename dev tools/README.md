the tools in this folder are used to standardize any generated code.

`ai-eval.js` is the AI test bench (`npm run eval`): see docs/DEVELOPMENT.md, "AI test bench".

`reader-bench.js` is the Reader bench (`npm run bench:readers -- --model <id>`, or `--mock` for a stand-in model): it reads the sample papers in `bench/readers/` with the text reader and with your model, counts the fields each got right per reader, and saves `eval-results/reader-bench.json`, which AI settings → Reader bench shows so you can keep, per reader, which reading to use.
The pictures in the README, the tour (`docs/TOUR.md`), the guide and the landing page:

- `readme-screenshots.js` (`npm run screenshots`) takes every screenshot in `docs/screenshots/` from the demo cases, including the three phone screens in `phone-apps.png`. It needs Playwright: `npm install --no-save playwright && npx playwright install chromium`.
- `social-card.js` (run by `npm run screenshots`) draws `social-card.png`, the picture a shared link shows, from the workspace screenshot.
- `agent-run-gif.js` (`npm run agent-gif`) records the demo's recorded agent run as `agent-run.gif`. It also needs gifenc: `npm install --no-save playwright gifenc`.
- `readme-clips.js` (`npm run clips`, or `npm run clips -- records` for one) records the short animated clips, `clip-*.gif`: a few seconds each of the demo doing one thing, with a caption. A clip is a list of steps in `CLIPS` at the top of the file. It needs `npm install --no-save playwright gifenc pngjs`.
- `build-pages.js` builds the landing page and the demo for GitHub Pages (`.github/workflows/pages.yml` runs it on every push to main).

`test/docs-links.test.js` fails when a document shows a picture that isn't there, or when a screenshot in the folder is shown nowhere.

Releases: `changelog-draft.js` (`npm run changelog`) lists the pull requests merged since the last release tag, as a starting draft for `CHANGELOG.md`. `release-notes.js` prints the changelog's entry for a version; the desktop workflow puts it in the draft release when a tag is pushed. `ci-docs-only.js` tells CI whether a pull request changes only documents, so the browser tests can be skipped for it.

`demo-sweep.js` presses every menu item in a built copy of the demo and lists script errors, failed requests and error messages: run it after a change to what the demo can and can't do. `demo-sweep-deep.js` goes one level further and presses the buttons inside each window. Both take `SWEEP_CASE` (a demo case's key, such as `farm`) and exit 1 on a script error or a failed request; the tests run the menu sweep on the first lawsuit and the farm (`test/e2e/demo-sweep.spec.js`). For the deep one, `SWEEP_MAX=0` presses every button and `SWEEP_FILL=1` fills the empty fields first. `demo-sweep-phone.js` opens each window on a phone-sized touch screen and lists what runs off the side or is too small to tap.
