// Starts SuperSuit for the browser tests on a throwaway data folder, which is deleted when the server stops.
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
  // The phone link's https on PORT + 7: PORT + 1 to + 6 are the stand-in services below
  PHONE_HTTPS_PORT: String(Number(process.env.E2E_PORT || 8799) + 7),
  // A copy of the repo's plugins (#314), so tests can install and remove plugins without touching the repo
  OPENCASE_PLUGINS_DIR: path.join(dir, "plugins"),
  // Small, so a test can send a case that is too large without building 200 MB of it (cloud-large.spec.js)
  OPENCASE_MAX_CASE_MB: "30",
});
fs.cpSync(path.join(__dirname, "..", "..", "plugins"), process.env.OPENCASE_PLUGINS_DIR, { recursive: true });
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
process.env.SMTP_FROM = "SuperSuit <reminders@example.test>";
fs.writeFileSync(path.join(os.tmpdir(), `opencase-e2e-mail-${process.env.PORT}.path`), MAIL_LOG);

// Stand-ins for the Free Law Project services (#77): Doctor answers with one hidden-text finding on page 1 of any
// PDF and fixed text for other files; the citation service finds "<volume> Ga. App. <page>" citations.
const http = require("http");
const DOCTOR_PORT = Number(process.env.PORT) + 2;
const CITATIONS_PORT = Number(process.env.PORT) + 3;
const COURTLISTENER_PORT = Number(process.env.PORT) + 4;
const WEB_PORT = Number(process.env.PORT) + 5;
const readBody = req => new Promise(resolve => { const chunks = []; req.on("data", c => chunks.push(c)); req.on("end", () => resolve(Buffer.concat(chunks))); });
http.createServer(async (req, res) => {
  const body = (await readBody(req)).toString("latin1");
  res.setHeader("Content-Type", "application/json");
  if (req.method === "GET") return res.end("Heartbeat detected.");
  if (req.url.startsWith("/utils/check-redactions/pdf/")) {
    return res.end(JSON.stringify({ error: false, results: /filename="[^"]*\.pdf"/i.test(body) ? { 1: [{ bbox: [10, 10, 90, 20], text: "SSN 123-45-6789" }] } : {} }));
  }
  if (req.url.startsWith("/extract/doc/text/")) {
    return res.end(JSON.stringify({ content: "Text read by Doctor from a WordPerfect file.", err: "", extension: "wpd", extracted_by_ocr: false, page_count: 1 }));
  }
  res.statusCode = 404; res.end("{}");
}).listen(DOCTOR_PORT, "127.0.0.1");
http.createServer(async (req, res) => {
  if (req.method === "GET") return res.end("ok");
  const { text } = JSON.parse((await readBody(req)).toString("utf8") || "{}");
  const citations = [...String(text || "").matchAll(/(\d+) Ga\. App\. (\d+)/g)].map(m => ({
    type: "FullCaseCitation", text: m[0], corrected: m[0], start: m.index, end: m.index + m[0].length,
    volume: m[1], reporter: "Ga. App.", page: m[2], plaintiff: "Smith", defendant: "Jones", year: "1990", pinCite: "", court: "gactapp"
  }));
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ citations }));
}).listen(CITATIONS_PORT, "127.0.0.1");
// Stand-in for CourtListener's citation-lookup API: "Ga. App." citations with volume 999 don't exist.
let docketChecks = 0;
// It also answers docket searches (issue #217) and, on /v0.4/, stands in for OpenCorporates' company search.
http.createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.method === "GET" && req.url.startsWith("/api/rest/v4/search/")) {
    const q = new URL(req.url, "http://x").searchParams.get("q") || "";
    // Judge research (#224): opinions by Judge Hale on motions to compel
    if (new URL(req.url, "http://x").searchParams.get("judge") === "Maria Hale") return res.end(JSON.stringify(/compel/.test(q) ? { count: 2, results: [
      { caseName: "Smith v. Lowe Builders", court: "N.D. Ga.", dateFiled: "2025-04-10", citation: [], docketNumber: "1:24-cv-0042", cluster_id: 901, absolute_url: "/opinion/901/smith-v-lowe/", opinions: [{ snippet: "Plaintiff's <mark>motion to compel</mark> is GRANTED. Defendant shall respond within 14 days." }] },
      { caseName: "Park v. Delta Storage", court: "N.D. Ga.", dateFiled: "2024-09-02", citation: [], docketNumber: "1:23-cv-0777", cluster_id: 902, absolute_url: "/opinion/902/park-v-delta/", opinions: [{ snippet: "The <mark>motion to compel</mark> is denied because Plaintiff did not confer in good faith first." }] }
    ] } : { count: 0, results: [] }));
    return res.end(JSON.stringify(/Acme/.test(q) ? { count: 3, results: [
      { caseName: "Doe v. Acme Rentals LLC", court: "N.D. Ga.", docketNumber: "1:24-cv-00123", dateFiled: "2024-03-01", dateTerminated: "2025-01-15", party: ["Jane Doe", "Acme Rentals LLC"], docket_absolute_url: "/docket/111/doe-v-acme-rentals-llc/" },
      { caseName: "Roe v. Acme Rentals LLC", court: "M.D. Ga.", docketNumber: "5:25-cv-00456", dateFiled: "2025-06-02", party: ["Richard Roe", "Acme Rentals LLC"], docket_absolute_url: "/docket/222/roe-v-acme-rentals-llc/" }
    ] } : { count: 0, results: [] }));
  }
  // Docket watch (#218): the docket grows from one entry to three after the first check
  if (req.method === "GET" && req.url.startsWith("/api/rest/v4/docket-entries/")) {
    docketChecks += 1;
    const entries = [{ id: 1, entry_number: 1, date_filed: "2026-11-02", description: "COMPLAINT against Acme Rentals LLC", recap_documents: [] }];
    if (docketChecks > 1) entries.unshift(
      { id: 3, entry_number: 13, date_filed: "2026-12-09", description: "ORDER setting hearing. Responses due by January 15, 2027.", recap_documents: [] },
      { id: 2, entry_number: 12, date_filed: "2026-12-09", description: "MOTION to Dismiss by Acme Rentals LLC", recap_documents: [{ description: "Motion to Dismiss", is_available: true, filepath_local: "recap/gov.uscourts.gand.1/gov.uscourts.gand.1.12.0.pdf", page_count: 1 }] });
    return res.end(JSON.stringify({ count: entries.length, results: entries }));
  }
  if (req.method === "GET" && req.url.startsWith("/storage/")) {
    res.setHeader("Content-Type", "application/pdf");
    return res.end(require("fs").readFileSync(require("path").join(__dirname, "..", "fixtures", "info-sample.pdf")));
  }
  if (req.method === "GET" && req.url.startsWith("/v0.4/companies/search")) {
    return res.end(JSON.stringify({ results: { total_count: 1, companies: [{ company: {
      name: "ACME RENTALS LLC", company_number: "21000123", jurisdiction_code: "us_ga", current_status: "Active/Compliance", company_type: "Domestic Limited Liability Company",
      incorporation_date: "2019-04-02", registered_address_in_full: "100 Peachtree St, Atlanta, GA 30303", agent_name: "Registered Agents Inc", agent_address: "5 Agent Way, Atlanta, GA",
      opencorporates_url: "https://opencorporates.com/companies/us_ga/21000123" } }] } }));
  }
  const text = new URLSearchParams((await readBody(req)).toString("utf8")).get("text") || "";
  const results = [...text.matchAll(/(\d+) Ga\. App\. (\d+)/g)].map(m => ({
    citation: m[0], start_index: m.index, end_index: m.index + m[0].length, error_message: "",
    status: m[1] === "999" ? 404 : 200,
    clusters: m[1] === "999" ? [] : [{ case_name: "Smith v. Jones", date_filed: "1990-05-01", absolute_url: "/opinion/1/smith-v-jones/" }]
  }));
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(results));
}).listen(COURTLISTENER_PORT, "127.0.0.1");
process.env.COURTLISTENER_URL = `http://127.0.0.1:${COURTLISTENER_PORT}`;
process.env.COURTLISTENER_STORAGE_URL = `http://127.0.0.1:${COURTLISTENER_PORT}/storage/`;
process.env.OPENCORPORATES_URL = `http://127.0.0.1:${COURTLISTENER_PORT}`;
process.env.OPENCORPORATES_API_TOKEN = "test-token";
// A web site to capture (issue #210): /old redirects to /post; /save/... stands in for the Internet Archive
http.createServer((req, res) => {
  if (req.url === "/old") { res.writeHead(302, { Location: "/post" }); return res.end(); }
  if (req.url === "/post") { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "X-Site": "stand-in" }); return res.end("<!doctype html><title>Landlord post</title><h1>No refunds, ever.</h1><p>Posted by the landlord.</p>"); }
  if (req.url.startsWith("/save/")) { res.writeHead(200, { "Content-Location": `/web/20261210120000/${req.url.slice(6)}` }); return res.end("saved"); }
  res.writeHead(404); res.end();
}).listen(WEB_PORT, "127.0.0.1");
process.env.CAPTURE_ARCHIVE_URL = `http://127.0.0.1:${WEB_PORT}`;
process.env.CAPTURE_ALLOW_PRIVATE = "1";
process.env.E2E_WEB_URL = `http://127.0.0.1:${WEB_PORT}`;
// A stand-in for the Whisper ASR web service: two speakers, three lines, whatever the recording
const WHISPER_PORT = Number(process.env.PORT) + 6;
http.createServer(async (req, res) => {
  await readBody(req);
  if (req.method === "GET") return res.end("ok");
  if (!req.url.startsWith("/asr")) { res.writeHead(404); return res.end(); }
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ language: "en", text: "…", segments: [
    { start: 0.4, end: 3.1, text: " Did you get the repair invoice?", speaker: "SPEAKER_00" },
    { start: 3.4, end: 6.9, text: " Yes, I got it on March 3rd and I'm not paying it.", speaker: "SPEAKER_01" },
    { start: 7.2, end: 9.5, text: " Then I'll see you in court.", speaker: "SPEAKER_00" }
  ] }));
}).listen(WHISPER_PORT, "127.0.0.1");
process.env.TRANSCRIBE_URL = `http://127.0.0.1:${WHISPER_PORT}`;
process.env.DOCTOR_URL = `http://127.0.0.1:${DOCTOR_PORT}`;
process.env.CITATIONS_URL = `http://127.0.0.1:${CITATIONS_PORT}`;

const cleanUp = () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} };
process.on("exit", cleanUp);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));

// An iPhone backup for Search a phone (phone-search.spec.js reads it through the real server routes)
const BACKUPS = path.join(dir, "iphone-backups");
process.env.OPENCASE_IPHONE_BACKUPS = BACKUPS;
require("../phone-backup-fixture").makeBackup(BACKUPS).then(() => require("../../server.js"));
