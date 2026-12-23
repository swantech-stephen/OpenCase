# SuperSuit

[![Tests](https://github.com/swantech-stephen/SuperSuit/actions/workflows/test.yml/badge.svg)](https://github.com/swantech-stephen/SuperSuit/actions/workflows/test.yml)
[![Live demo](https://img.shields.io/badge/demo-try%20it%20in%20your%20browser-1f3a5f)](https://swantech-stephen.github.io/SuperSuit/)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL%20v3-blue)](LICENSE)

**Everyone's record keeper, and the tools to put those records to work.**

*Everyone needs their supersuit. A suit does nothing on its own; it makes the person wearing it stronger.*

SuperSuit keeps the papers a life runs on, for a household, a farm, a small business or a law practice, on your own computer. Then it uses them: to answer a question, add up a month, back up a letter, or carry a lawsuit, with every line linked to the page that proves it.

**[Try the live demo](https://swantech-stephen.github.io/SuperSuit/)** · [Get started](#get-started) · [Tour](docs/TOUR.md) · [Guide](docs/GUIDE.md)

![A farm's records in SuperSuit: every area on one screen, the month added up on one page, the dates coming due, and every payment with the page it's on](docs/screenshots/clip-records.gif)

## What it does

### 1. One place for everything

Drop in a PDF, a photo, a Word file, an email, a text thread or a recording. It is read (scans too), dated, named, sorted and fitted in with what you already keep. One search box finds any page and any tool.

### 2. Your phone is the quickest way in

SuperSuit hands out its own small phone apps from a QR code, with no app store and no account: **Testify** for notes, **Scanner** for paper, and others for receipts, mileage, hours and logs. They work without a signal and send later.

![Three phone screens: the Phone apps home, Quick log's one-tap button, and Receipts with an amount typed in](docs/screenshots/phone-apps.png)

### 3. No network needed

It runs on your computer and your records stay there. Turn on **offline** and nothing leaves it.

### 4. People first, AI second

Every feature is a button you can press yourself. The built-in agent presses the same buttons: it sorts papers, checks a bill against the payments, drafts a response, and shows each step so you can undo it. It is optional, and it works with a free model running on your own computer.

![An agent run on the demo case: it lists the deadlines, links an invoice to a claim that had no proof, and says what is left](docs/screenshots/agent-run.gif)

### 5. The right page when it counts

Every total, date and fact links to its source. So when you need it, the proof is one click away: a letter about a wrong bill, a packet for the bank or for tax time, an exhibit at trial.

![A case in SuperSuit: the chronology with each fact cited to its page, the case board connecting claims to proof, and the proof chart](docs/screenshots/clip-proof.gif)

## What people use it for

| | |
|---|---|
| **Home** | Important papers, policies, loans, renewals, an inventory, a packet for tax time |
| **Farm and business** | Sales, expenses, equipment, payroll, contracts, permits, a price board for the counter |
| **Everyday trouble** | Step-by-step help with a deposit, a debt collector, an insurance claim or small claims court, with the letters and the records behind them |
| **A lawsuit** | Exhibits, a cited chronology, discovery, deadlines from the court's rules, motions, a case board, a mock trial with an AI jury, and trial day itself, for lawyers and for people on their own |

The [tour](docs/TOUR.md) shows each of these with pictures.

## Try it

**[Open the live demo](https://swantech-stephen.github.io/SuperSuit/)**: no account, no install, nothing saved. It has a [farm's year of records](https://swantech-stephen.github.io/SuperSuit/demo/?case=farm) and five fairy-tale lawsuits, such as [Three Little Pigs v. Wolfe](https://swantech-stephen.github.io/SuperSuit/demo/?case=pigs) and the Pied Piper's [unpaid invoice](https://swantech-stephen.github.io/SuperSuit/demo/?case=piper). Press **Watch the agent work** to see a recorded agent run.

## Get started

```bash
npm install
npm run start
```

Open http://localhost:13641. The first account you register becomes the admin.

- **Desktop app** for Windows, macOS and Linux, with its own local AI model: see [docs/DESKTOP.md](docs/DESKTOP.md) and the [releases page](https://github.com/swantech-stephen/SuperSuit/releases).
- **Docker**: put `JWT_SECRET=<long random value>` in a `.env` file and run `docker compose up -d --build`.
- **Claude Code**: a [plugin](claude-code-plugin/README.md) gives Claude Code SuperSuit's own tools on the matter open in your browser.

More: [Tour](docs/TOUR.md) · [Guide](docs/GUIDE.md) · [Developers](docs/DEVELOPMENT.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Changelog](CHANGELOG.md)

## License

[GNU Affero General Public License v3.0](LICENSE). Formerly OpenCase; cases, backups and links made under the old name keep working.

SuperSuit is not a law firm, an accountant or an insurer, and does not give legal, tax or financial advice. Check every draft, total, deadline and AI answer yourself, or with a professional, before you rely on it or file it.
