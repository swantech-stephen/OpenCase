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
// A tiny SMTP sink for the reminder emails (#180): it accepts every message and writes it to mail.log in the data
// folder; its path goes in a file in the temp folder, where email-reminders.spec.js finds it
const net = require("net");
const MAIL_LOG = path.join(dir, "mail.log");
const SMTP_PORT = Number(process.env.E2E_PORT || 8799) + 1;
net.createServer(sock => {
  let data = false, body = "";
  sock.write("220 e2e ESMTP\r\n");
  sock.on("data", chunk => {
    for (const line of chunk.toString("utf8").split(/\r\n/)) {
      if (data) {
        if (line === ".") { data = false; fs.appendFileSync(MAIL_LOG, body + "\n=====\n"); body = ""; sock.write("250 OK\r\n"); }
        else body += line + "\n";
        continue;
      }
      if (!line) continue;
      const cmd = line.slice(0, 4).toUpperCase();
      if (cmd === "EHLO" || cmd === "HELO") sock.write("250 e2e\r\n");
      else if (cmd === "DATA") { data = true; sock.write("354 go\r\n"); }
      else if (cmd === "QUIT") { sock.write("221 bye\r\n"); sock.end(); }
      else sock.write("250 OK\r\n");
    }
  });
}).listen(SMTP_PORT, "127.0.0.1");
process.env.SMTP_URL = `smtp://127.0.0.1:${SMTP_PORT}`;
process.env.SMTP_FROM = "OpenCase <reminders@example.test>";
fs.writeFileSync(path.join(os.tmpdir(), `opencase-e2e-mail-${process.env.PORT}.path`), MAIL_LOG);

const cleanUp = () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} };
process.on("exit", cleanUp);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));

require("../../server.js");
