// Run with: npm test
// The court document template registry, its rendering, and the optional 28-line pleading paper.
const test = require("node:test");
const assert = require("node:assert/strict");
const DocTemplates = require("../modules/doc-templates");
const PleadingPaperLayout = require("../modules/pleading-paper-layout");

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));

/** Stand-ins for the window.doc* functions, enough to see that the template calls each one */
const chrome = {
  courtHeader: () => "<!--court-header-->",
  caption: (ctx, title) => `<!--caption:${title}-->`,
  titleBlock: (title) => `<!--title:${title}-->`,
  signatureBlock: () => "<!--signature-->",
  certificateOfService: (ctx, title) => `<!--cos:${title}-->`,
  appearance: () => "Defendant, by and through undersigned counsel,",
  signerLines: () => ["<strong>Maribel Q. Counsel</strong>"],
  addressLines: (value, placeholders) => String(value || "").split("\n").map(s => s.trim()).filter(Boolean).map(esc).concat(String(value || "").trim() ? [] : placeholders),
  countHeading: (count, i) => `COUNT ${i + 1} - ${String(count.title).toUpperCase()}`,
  factText: esc
};

function makeCtx(overrides = {}) {
  return {
    info: { courtType: "Superior Court", caseNumber: "26-CV-00101", counselName: "Maribel Q. Counsel", counselBarNumber: "000000", counselFirm: "Tale & Moral, LLP", filerAddress: "100 Example Street\nHollowbrook, GA 30000", filerPhone: "(404) 555-0101", filerEmail: "m@example.com", serveOnName: "Ulric Wolfe", serveOnAddress: "1 Sample Hollow Road\nHollowbrook, GA 30000" },
    isDefense: false,
    plaintiff: "Penelope Porcino",
    defendant: "Ulric Wolfe",
    countyName: "Hollowbrook",
    county: "HOLLOWBROOK",
    court: "SUPERIOR COURT",
    caseNo: "26-CV-00101",
    represented: true,
    activeParty: "Penelope Porcino",
    opposingParty: "Ulric Wolfe",
    activeRole: "Plaintiff",
    opposingRole: "Defendant",
    ...overrides
  };
}

const COUNTS = [{ title: "Breach of Contract", description: "Defendant agreed to pay.\nDefendant did not pay." }, { title: "Conversion", description: "Defendant kept the goods." }];
const text = (html) => html.replace(/<!--.*?-->/g, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const render = (id, ctx = makeCtx(), data = {}) => DocTemplates.render(DocTemplates.get(id), ctx, { counts: COUNTS, today: "March 3, 2026", ...data }, chrome);

test("the registry holds the Phase 1 and Phase 2 templates, each fully described", () => {
  const ids = DocTemplates.list().map(t => t.id);
  for (const id of ["retainer-agreement", "litigation-hold", "preservation-letter", "case-evaluation-memo", "complaint", "answer", "summons-request", "affidavit-of-service", "motion-to-dismiss"]) {
    assert.ok(ids.includes(id), `missing ${id}`);
  }
  assert.equal(new Set(ids).size, ids.length, "ids are unique");
  const phases = DocTemplates.PHASES.map(p => p.id);
  for (const t of DocTemplates.list()) {
    assert.ok(phases.includes(t.phase), `${t.id} has an unknown phase`);
    assert.ok(t.title && t.description, `${t.id} needs a title and description`);
    assert.ok(["filing", "letter", "agreement", "memo", "existing"].includes(t.format), `${t.id} format`);
    if (t.format === "existing") assert.ok(t.handler, `${t.id} needs a handler`);
    else assert.ok(t.sections.length > 0, `${t.id} needs sections`);
  }
  assert.deepEqual(DocTemplates.byPhase().map(g => g.phase.id), ["pre-litigation", "pleadings", "discovery"]);
});

test("the complaint and answer reuse the existing generator instead of a second copy", () => {
  assert.equal(DocTemplates.get("complaint").handler, "generateLegalPleading");
  assert.equal(DocTemplates.get("answer").handler, "generateLegalPleading");
  assert.throws(() => render("complaint"), /own function/);
});

test("every new template renders with no leftover undefined or [object Object]", () => {
  for (const t of DocTemplates.list().filter(x => x.format !== "existing")) {
    for (const ctx of [makeCtx(), makeCtx({ represented: false, info: {}, plaintiff: "", defendant: "", countyName: "", caseNo: "", activeParty: "", opposingParty: "" })]) {
      const html = DocTemplates.render(t, ctx, { counts: COUNTS, today: "March 3, 2026" }, chrome);
      assert.ok(!/undefined|\[object|NaN/.test(html), `${t.id} has a leftover value`);
      assert.ok(html.includes(`data-template="${t.id}"`));
    }
  }
});

test("blank case details and inputs show [bracketed placeholders]", () => {
  const ctx = makeCtx({ info: {}, plaintiff: "", defendant: "", countyName: "", caseNo: "", activeParty: "", opposingParty: "", represented: false });
  const body = text(DocTemplates.render(DocTemplates.get("litigation-hold"), ctx, {}, chrome));
  assert.match(body, /\[Custodians\]/);
  assert.match(body, /\[describe the subject matter of the dispute\]/);
  assert.match(body, /\[start date\]/);
});

test("the retainer follows the fee arrangement and fills in the parties and scope from the counts", () => {
  const hourly = text(render("retainer-agreement", makeCtx(), { inputs: { feeType: "Hourly", feeTerms: "$350 per hour", trustDeposit: "$2,500" } }));
  assert.match(hourly, /at the rate of \$350 per hour/);
  assert.match(hourly, /deposit \$2,500/);
  assert.match(hourly, /Breach of Contract/);
  assert.match(hourly, /Penelope Porcino/);
  assert.match(hourly, /Tale &amp; Moral, LLP/);
  const contingent = text(render("retainer-agreement", makeCtx(), { inputs: { feeType: "Contingent fee", feeTerms: "33 1/3%" } }));
  assert.match(contingent, /contingent on a recovery/);
  assert.match(contingent, /33 1\/3%/);
  const flat = text(render("retainer-agreement", makeCtx(), { inputs: { feeType: "Flat fee", feeTerms: "$5,000" } }));
  assert.match(flat, /flat fee of \$5,000/);
});

test("the litigation hold lists custodians, the date range and the subject matter", () => {
  const body = text(render("litigation-hold", makeCtx(), { inputs: { custodians: "Ulric Wolfe\nOffice manager", dateFrom: "January 1, 2024", dateTo: "the present", subject: "the sale of the straw house", systems: "Slack\nlaptops" } }));
  assert.match(body, /TO: Ulric Wolfe; Office manager/);
  assert.match(body, /from January 1, 2024 through the present/);
  assert.match(body, /the sale of the straw house/);
  assert.match(body, /Slack; laptops/);
  assert.match(body, /Do not delete/i);
});

test("the preservation letter is addressed to the other side and names the evidence", () => {
  const body = text(render("preservation-letter", makeCtx(), { inputs: { accounts: "wolfe@example.com", domains: "@wolfe.example", hardware: "Office laptop", items: "The signed lease", responseDays: "14" } }));
  assert.match(body, /Ulric Wolfe/);
  assert.match(body, /1 Sample Hollow Road/);
  assert.match(body, /wolfe@example\.com/);
  assert.match(body, /@wolfe\.example/);
  assert.match(body, /Office laptop/);
  assert.match(body, /The signed lease/);
  assert.match(body, /within 14 days/);
  const defaulted = text(render("preservation-letter"));
  assert.match(defaulted, /within 10 days/);
});

test("the case evaluation memo is internal work product with a table of counts", () => {
  const html = render("case-evaluation-memo");
  const body = text(html);
  assert.match(body, /PRIVILEGED AND CONFIDENTIAL/);
  assert.match(body, /COUNT 1 - BREACH OF CONTRACT/);
  assert.match(body, /COUNT 2 - CONVERSION/);
  assert.ok(!html.includes("<!--cos"), "no certificate of service on an internal memo");
  assert.ok(!html.includes("<!--court-header"), "no court header on an internal memo");
});

test("court filings carry the court header, caption, signature block and (when needed) the certificate of service", () => {
  for (const id of ["summons-request", "affidavit-of-service", "motion-to-dismiss"]) {
    const html = render(id);
    assert.ok(html.includes("<!--court-header-->") && html.includes("<!--caption:"), `${id} header and caption`);
  }
  assert.ok(render("motion-to-dismiss").includes("<!--cos:"));
  assert.ok(render("motion-to-dismiss").includes("<!--signature-->"));
  assert.ok(!render("summons-request").includes("<!--cos:"));
  assert.ok(!render("affidavit-of-service").includes("<!--cos:"));
  assert.ok(!render("affidavit-of-service").includes("<!--signature-->"));
});

test("the motion to dismiss cites the Georgia rule, or the federal rule in federal court, and takes each count in turn", () => {
  const georgia = text(render("motion-to-dismiss"));
  assert.match(georgia, /O\.C\.G\.A\. § 9-11-12\(b\)\(6\)/);
  assert.ok(!/Fed\. R\. Civ\. P\./.test(georgia));
  assert.match(georgia, /COUNT 1 - BREACH OF CONTRACT fails to state a claim/);
  assert.match(georgia, /COUNT 2 - CONVERSION fails to state a claim/);
  assert.match(georgia, /\[Cite controlling authority/);
  assert.match(georgia, /Brief in Support/i);
  const federal = text(render("motion-to-dismiss", makeCtx({ info: { ...makeCtx().info, courtType: "U.S. District Court" } })));
  assert.match(federal, /Fed\. R\. Civ\. P\. 12\(b\)\(6\)/);
  assert.ok(!/O\.C\.G\.A\./.test(federal));
  assert.ok(!/\b(?:v\.|F\.\dd|S\.E\.2d|Ga\. App\.)\s*\d/.test(georgia), "no invented case citations");
});

test("the affidavit of service records who, when, where and how, and has a notary block", () => {
  const body = text(render("affidavit-of-service", makeCtx(), { inputs: { serverName: "Sam Server", personServed: "Ulric Wolfe", dateServed: "March 10, 2026", timeServed: "2:15 p.m.", placeServed: "1 Sample Hollow Road", method: "Personal delivery to the defendant" } }));
  assert.match(body, /Sam Server/);
  assert.match(body, /March 10, 2026 at 2:15 p\.m\./);
  assert.match(body, /Summons and Complaint/);
  assert.match(body, /by personal delivery to the defendant/);
  assert.match(body, /O\.C\.G\.A\. § 9-11-4\(g\)/);
  assert.match(body, /NOTARY PUBLIC/);
});

test("the summons request names the service address, method and rule", () => {
  const body = text(render("summons-request", makeCtx(), { inputs: { serviceAddress: "1 Sample Hollow Road", serviceMethod: "A private process server", filedOn: "March 3, 2026" } }));
  assert.match(body, /TO THE CLERK/);
  assert.match(body, /March 3, 2026/);
  assert.match(body, /1 Sample Hollow Road/);
  assert.match(body, /by a private process server/);
  assert.match(body, /O\.C\.G\.A\. § 9-11-4/);
});

test("user-entered text is HTML-escaped", () => {
  const html = render("litigation-hold", makeCtx({ plaintiff: "<b>X</b>", activeParty: "<b>X</b>" }), { inputs: { custodians: "<script>alert(1)</script>", subject: "A & B" } });
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes("<b>X</b>"));
  assert.match(html, /A &amp; B/);
});

test("AI text replaces the placeholder in an AI section only", () => {
  const body = text(render("motion-to-dismiss", makeCtx(), { ai: { argument: "The first claim lacks a duty.\nThe second claim lacks damages.", motion: "ignored" } }));
  assert.match(body, /The first claim lacks a duty\./);
  assert.match(body, /The second claim lacks damages\./);
  assert.ok(!/ignored/.test(body));
});

test("missingFields reports what a template needs that the case lacks", () => {
  const t = DocTemplates.get("preservation-letter");
  const blank = makeCtx({ info: { courtType: "Superior Court" }, plaintiff: "", countyName: "", represented: true });
  const labels = DocTemplates.missingFields(t, blank, { counts: [] }).map(m => m.label);
  for (const label of ["Plaintiff", "County", "Attorney name", "Georgia Bar No.", "Mailing address", "Name to serve documents on", "Address to serve documents on"]) {
    assert.ok(labels.includes(label), `expected ${label}`);
  }
  assert.deepEqual(DocTemplates.missingFields(t, makeCtx(), { counts: [] }), []);
  // extrasOnly leaves out what preflightDocument already checks itself
  const extras = DocTemplates.missingFields(DocTemplates.get("motion-to-dismiss"), makeCtx({ caseNo: "", plaintiff: "" }), { counts: [] }, { extrasOnly: true });
  assert.deepEqual(extras, []);
  const full = DocTemplates.missingFields(DocTemplates.get("motion-to-dismiss"), makeCtx({ caseNo: "" }), { counts: [] }).map(m => m.label);
  assert.deepEqual(full, ["Case / docket number", "At least one count"]);
});

test("aiRequest builds a schema for the template's sections and parseAiResult keeps only those", () => {
  const t = DocTemplates.get("case-evaluation-memo");
  const req = DocTemplates.aiRequest(t, makeCtx(), { counts: COUNTS, facts: ["On or about May 1, the defendant did a thing"] });
  const schema = req.response_format.json_schema.schema;
  assert.deepEqual(Object.keys(schema.properties), t.ai.sections);
  assert.deepEqual(schema.required, t.ai.sections);
  assert.match(req.messages[0].content, /never invent a citation/);
  assert.match(req.messages[1].content, /Breach of Contract/);
  assert.equal(DocTemplates.aiRequest(DocTemplates.get("retainer-agreement"), makeCtx(), {}), null);

  const parsed = DocTemplates.parseAiResult(t, { summary: "  Good case.  ", claims: "", extra: "nope", defenses: 5 });
  assert.deepEqual(parsed, { summary: "Good case.", defenses: "5" });
  assert.deepEqual(DocTemplates.parseAiResult(t, null), {});
  assert.equal(DocTemplates.parseAiResult(t, { summary: "x".repeat(20000) }).summary.length, 6000);
});

test("pleading paper is off by default and turns on in the document and in the export CSS", () => {
  assert.equal(PleadingPaperLayout.requiredBy(makeCtx()), false);
  assert.equal(PleadingPaperLayout.requiredBy(makeCtx({ info: { pleadingPaper: true } })), true);
  assert.equal(PleadingPaperLayout.requiredBy(makeCtx({ jurisdiction: { pleadingPaper: true } })), true);

  assert.ok(!PleadingPaperLayout.isOn(render("motion-to-dismiss")));
  const on = render("motion-to-dismiss", makeCtx(), { pleadingPaper: true });
  assert.ok(PleadingPaperLayout.isOn(on));
  assert.ok(!PleadingPaperLayout.isOn(render("retainer-agreement", makeCtx(), { pleadingPaper: true })), "letters and agreements are never numbered");

  const gutter = PleadingPaperLayout.gutterHtml();
  assert.equal((gutter.match(/<div>\d+<\/div>/g) || []).length, 28);
  assert.match(gutter, /<div>1<\/div>/);
  assert.match(gutter, /<div>28<\/div>/);
  assert.ok(!/<div>29<\/div>/.test(gutter));
  assert.match(PleadingPaperLayout.css(), /line-height: 24pt/);
  assert.equal(28 * PleadingPaperLayout.LINE_HEIGHT_PT, 672); // fits the 9.5in between 0.75in margins
});

test("templates follow the case's jurisdiction: no Georgia citations in a Florida case", () => {
  const Jurisdictions = require("../modules/jurisdictions");
  const fl = makeCtx({ jurisdiction: Jurisdictions.get("FL") });
  for (const t of DocTemplates.list().filter(x => x.format !== "existing")) {
    const body = text(render(t.id, fl));
    assert.ok(!/O\.C\.G\.A|Georgia|Civil Action File No/.test(body), `${t.id} still cites Georgia in a Florida case`);
  }
  assert.match(text(render("motion-to-dismiss", fl)), /\[rule on dismissal for failure to state a claim\]/);
  assert.match(text(render("affidavit-of-service", fl)), /STATE OF FLORIDA/);
  assert.match(text(render("motion-to-dismiss", makeCtx({ jurisdiction: Jurisdictions.get("GA") }))), /O\.C\.G\.A\. § 9-11-12\(b\)\(6\)/);
  assert.match(text(render("motion-to-dismiss", makeCtx({ jurisdiction: Jurisdictions.get("US") }))), /Fed\. R\. Civ\. P\. 12\(b\)\(6\)/);
});

test("a certificate of service names what was served, when, how and on whom, and where its date is recorded", () => {
  const body = text(render("certificate-of-service", makeCtx(), { inputs: { served: "Our document production", batesRange: "PLTF-000001 through PLTF-000040", servedOn: "2026-07-06", method: "hand delivery", recipients: "Ulric Wolfe\n1 Sample Hollow Road" } }));
  assert.match(body, /on July 6, 2026, I served a true and correct copy of .*Production of Documents , Bates numbered PLTF-000001 through PLTF-000040, upon .* by hand delivery/);
  assert.match(body, /Ulric Wolfe 1 Sample Hollow Road/);
  const html = render("certificate-of-service", makeCtx(), { inputs: { served: "Our interrogatories", servedOn: "" } });
  assert.ok(html.includes("<!--caption:CERTIFICATE OF SERVICE-->") && html.includes("<!--signature-->") && !html.includes("<!--cos:"));
  assert.match(text(html), /Interrogatories to /);
  assert.equal(DocTemplates.serviceList({ served: "Our requests for production" }), "documentRequests");
  assert.equal(DocTemplates.serviceList({ served: "Our requests for admission" }), "timeline");
  assert.equal(DocTemplates.serviceList({ served: "Our document production" }), "");
});
