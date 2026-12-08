// Starts OpenCase for the browser tests on a throwaway data folder, which is deleted when the server stops.
// The server keeps ./data under its working folder, so it runs from a new temporary folder.
const fs = require("fs");
const os = require("os");
const path = require("path");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opencase-e2e-"));
process.chdir(dir);
Object.assign(process.env, {
  PORT: process.env.E2E_PORT || "8799",
  HOST: "127.0.0.1",
  JWT_SECRET: "e2e-only",
  AI_KEY_SECRET: "e2e-only",
  NODE_ENV: "development",
});
const cleanUp = () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} };
process.on("exit", cleanUp);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));

require("../../server.js");
