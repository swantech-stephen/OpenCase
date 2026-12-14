# OpenCase desktop app

One install that runs everything on your own computer: the OpenCase server, the app in its own window, and a
local AI model. Nothing is sent anywhere unless you choose a cloud AI provider in AI settings.

## First run

The first time it opens, OpenCase asks how to run the AI:

- **Download a starter model** (a few GB, once). It runs with the bundled llama.cpp server.
- **Use a model I already have**: pick a `.gguf` file.
- **Use LM Studio**: if LM Studio is already running its server on port 1234, OpenCase uses it and skips this
  step.

You can change this later under **File → AI model…**. **File → Open data folder** shows where your cases are kept
(the app-data folder for OpenCase on your system). Back them up like any other files.

## Building the installers

The **Desktop app** workflow (Actions tab, or a `v*` tag) builds a Windows installer, a macOS disk image and a
Linux AppImage, and attaches them to the run. To build on your own computer:

```bash
cd desktop
npm install
node fetch-runner.js
npm run dist
```

`fetch-runner.js` downloads the latest llama.cpp release for your system into `desktop/runner`. Without it the
app still builds, and the setup screen offers only LM Studio. `npm start` runs the app without packaging it.

The installers aren't code-signed, so Windows SmartScreen and macOS Gatekeeper warn on first open (on macOS,
right-click the app and choose **Open**). Signing needs a certificate from Microsoft or Apple.

## How it fits together

- `desktop/prepare.js` copies the app (server, pages, `modules/`, `styles/`) into `desktop/app`.
- `desktop/main.js` starts that server inside the app, with its data in the app-data folder and a saved login
  secret, then opens the window. Links to other sites open in your browser.
- `desktop/runner.js` decides at start: something already answers on port 1234 (LM Studio), a chosen model
  with the bundled runner, or the setup screen. The runner listens on 127.0.0.1 only and stops when you quit.
- `desktop/models.json` lists the starter models offered for download.
