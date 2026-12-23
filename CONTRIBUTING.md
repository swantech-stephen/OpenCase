# Contributing to SuperSuit

Thanks for helping. SuperSuit is for people keeping the records their lives run on, many of them in the middle of a dispute without a lawyer, so the bar is: it must be easy to use, it must not lose their work, and it must never say more than it knows.

## What we are building toward

SuperSuit has five core parts. A change should make one of them better and none of them worse.

1. **One place to put everything.** Drop a file in, from anywhere, and it is taken in: read, dated, named, sorted and fitted in with what is already kept. Taking a document in is the front door, so it has to be the easiest thing in the app.
2. **The phone is the quickest way in.** The small phone apps (Testify, Scanner, Receipts and the rest) exist so a record is made the moment it happens. Each does one thing, works with no signal and sends later.
3. **It works with no network.** Everything that can run on the person's own computer does. Nothing may need an outside host to work at all, and offline mode has to stay a real promise.
4. **People first, AI second.** Every feature is a button, a form or a list a person can use by hand. The agent gets it by calling the same function (see `AGENTS.md`, "Agent tools"), so anything an agent can do, a person can do without one. Build the by-hand way first. Agent tools are then written so a small model on the person's own computer can use them: plain names, short descriptions, forgiving arguments, and a suggestion a person accepts in preference to a silent change.
5. **The source document, ready when it counts.** Whatever SuperSuit says (a total, a date, a fact, a line in a draft) links to the page it came from, and records are cross-referenced as they come in. The payoff is being able to put the right page in front of the right person at the right moment: a letter about a wrong bill, a packet for the bank, an exhibit at trial. A feature that states something without its source is not finished.

The law is the hardest place these are tested, which is why so much of SuperSuit is built for it, but it is not the only one. The same connections help someone find a paper, study their own records or produce a new one for a business, a farm or a household. The measure is the same everywhere: less work between a question and what the record shows.

## Ways to help

- **Report a bug.** Open an issue with what you did, what you expected and what happened. The [live demo](https://swantech-stephen.github.io/SuperSuit/) is a good place to reproduce one.
- **Suggest something.** Say who it's for and what they're trying to get done. A real situation beats a feature list.
- **Add your court's rules.** Deadlines and forms differ by state and court; see [docs/RULES-COVERAGE.md](docs/RULES-COVERAGE.md) for what's covered.
- **Write a plugin.** A plugin adds a tool, a jurisdiction or a template without touching the app; see [docs/PLUGINS.md](docs/PLUGINS.md).
- **Send a pull request.** Small and focused is easiest to review.

Never put a real person's case in an issue, a test or a screenshot. Use the demo cases or make something up.

## Running it

```bash
npm install
npm run start
```

`package-lock.json` is kept in the repository so every install gets the same versions. When a change adds or updates a package, commit the lockfile with it; CI and the Docker image install with `npm ci`, which fails if the two disagree.

Open http://localhost:13641. The first account you register is the administrator. Settings, the MCP server and everything else are in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## How the code is laid out

There is no build step. The browser loads plain ES modules from `modules/`, one feature per file, and `server.js` is a small Express server. The rules that keep 1,600 modules manageable are in [AGENTS.md](AGENTS.md); the short version:

- A function the page calls is attached to `window` in its own file under `modules/`, and the file is imported in `modules/index.js`.
- Logic with no page code (rules, wording, parsing) goes in a shared module that Node can `require`, so it can be unit tested.
- Styles go in their own file under `styles/`, imported in `style.css`, using the tokens in `styles/variables.css`.
- Anything a person can do with a button, the agent can do with a tool that calls the same function.

## Tests

```bash
npm test                                              # unit tests
npx playwright test -c test/e2e <name> --trace off    # browser tests for one spec
```

A change comes with a test that would have caught the problem, or that shows the feature working. Screens people use get a browser test. Both suites run on every pull request.

## What we look for in a change

- **Plain words.** Write for someone reading a legal paper for the first time. Explain a term the first time it appears.
- **No advice.** SuperSuit organizes, counts, drafts and explains. It doesn't tell anyone what they should do in their case, and drafts say to check them before filing.
- **Their data stays theirs.** Nothing leaves the computer unless the person chose it, and anything that does shows up in the network log.
- **Works with a small local model, and with none.** AI features degrade to a manual path.
- **Works on a phone** and with a keyboard and screen reader.

## Security

Please don't open a public issue for a security problem. See [SECURITY.md](SECURITY.md).

## License

By contributing you agree that your contribution is licensed under the [GNU Affero General Public License v3.0](LICENSE), like the rest of the project.
