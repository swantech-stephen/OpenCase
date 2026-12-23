# Security

SuperSuit holds confidential case files, so security reports are taken seriously.

## Reporting a problem

Please report it privately, not in a public issue:

1. Go to the repository's **Security** tab and choose **Report a vulnerability** ([direct link](https://github.com/swantech-stephen/SuperSuit/security/advisories/new)).
2. Say what you found, how to reproduce it, and what someone could do with it.

Please don't include anyone's real case data in a report. The demo cases are enough to show most problems.

You can expect an acknowledgement within a week. Fixes for confirmed problems are released as soon as they are ready, and the report is credited unless you'd rather it wasn't.

## What's in scope

- The server (`server.js` and the server-only modules): sign-in, sessions, who can read or change a case, share links, the phone links, uploads.
- The workspace in the browser: anything that lets one case's or one person's data reach another, or that runs code from a document someone uploaded.
- The desktop app and its updater.
- The phone apps handed out from a QR code.

## How SuperSuit is meant to be run

- It is self-hosted. Whoever runs the server holds the data; set `JWT_SECRET`, and `CASE_ENCRYPTION=1` to encrypt saved cases at rest.
- Phone links, TV links and share links are secret addresses: anyone who has one can use it until it is turned off. Treat them like passwords.
- With a local AI model, nothing about a case leaves the computer. With a cloud model, the text sent is what the person asked the AI to read. **Privacy & network** (the Online chip at the top) lists every outside request, and has a switch that blocks them all.

Configuration is described in [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).
