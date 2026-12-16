// Run with: npm test
// Find response: picking the pages that hold one request's response, checking the AI's reply, and applying it.
const test = require("node:test");
const assert = require("node:assert/strict");
const RF = require("../modules/response-finder");

function caseWithDocs() {
  return {
    partyRole: "PLAINTIFF",
    timeline: [
      { event: "Admit that you received Invoice #1042 on March 3.", servedBy: "PLAINTIFF", status: "Pending", response: "" },
      { event: "Admit that the roof leaked in April.", servedBy: "PLAINTIFF", status: "Pending", response: "Dnied" }
    ],
    interrogatories: [{ text: "Identify every person who inspected the roof.", servedBy: "PLAINTIFF", response: "" }],
    documentRequests: [],
    documents: [
      { id: "Exhibit 1", tags: ["exhibit"], pages: [{ rawText: "A photo of a cat." }] },
      { id: "Defendant's Responses", tags: ["discovery"], pages: [
        { rawText: "DEFENDANT'S RESPONSES TO PLAINTIFF'S FIRST REQUESTS FOR ADMISSION\nREQUEST NO. 1: Admit that you received Invoice #1042 on March 3.\nRESPONSE: Admitted." },
        { rawText: "REQUEST NO. 2: Admit that the roof leaked in April.\nRESPONSE: Defendant objects as vague. Subject to the objection, denied." },
        { rawText: "INTERROGATORY NO. 1: Identify every person who inspected the roof.\nANSWER: John Roofer and Amy Adjuster." }
      ] }
    ]
  };
}

test("the pages sent are the ones with the request's number and wording, not unrelated exhibits", () => {
  const c = caseWithDocs();
  const pages = RF.candidatePages(c, "admissions", 1);
  assert.ok(pages.length >= 1 && pages.length <= RF.MAX_PAGES);
  assert.ok(pages.some(p => p.label === "Defendant's Responses, Pg 2"));
  assert.ok(!pages.some(p => p.label.startsWith("Exhibit 1")));
});

test("the prompt names the request and its number, and lists the pages by label", () => {
  const c = caseWithDocs();
  const pages = RF.candidatePages(c, "interrogatories", 0);
  const [, user] = RF.buildMessages(c, "interrogatories", 0, pages);
  assert.match(user.content, /Interrogatory No\. 1, served by the Plaintiff \(find Defendant.s response\):\nIdentify every person who inspected the roof\./);
  assert.match(user.content, /=== Defendant's Responses, Pg 3 ===/);
});

test("a reply is checked: page must be one sent, admissions read admitted or denied from the words", () => {
  const pages = [{ label: "Defendant's Responses, Pg 2", text: "…" }];
  const r = RF.normalizeReply(JSON.stringify({ found: true, response: "Defendant objects as vague. Subject to the objection, denied.", status: "Objection", page: "defendant's responses, pg 2", reason: "Follows Request No. 2." }), "admissions", pages);
  assert.deepEqual([r.found, r.status, r.page], [true, "Denied", "Defendant's Responses, Pg 2"]);
  assert.equal(RF.normalizeReply({ found: true, response: "x", status: "Answered", page: "Exhibit 9, Pg 1" }, "interrogatories", pages).page, "");
  assert.equal(RF.normalizeReply({ found: true, response: "", status: "Answered", page: "" }, "interrogatories", pages).found, false);
  assert.equal(RF.normalizeReply("not json", "interrogatories", pages).found, false);
});

test("accepting a suggestion replaces the old response and status and records where it came from", () => {
  const c = caseWithDocs();
  assert.equal(RF.apply(c, "admissions", 1, { found: true, response: "Denied.", status: "Denied", page: "Defendant's Responses, Pg 2" }), true);
  assert.deepEqual([c.timeline[1].response, c.timeline[1].status, c.timeline[1].responseSource], ["Denied.", "Denied", "Defendant's Responses, Pg 2"]);
  assert.equal(RF.apply(c, "admissions", 9, { found: true, response: "x", status: "Denied" }), false);
});

test("the response format is a json_schema one, as LM Studio and OpenAI require", () => {
  const f = RF.buildSchema("admissions");
  assert.equal(f.type, "json_schema");
  assert.deepEqual(f.json_schema.schema.properties.status.enum, ["Admitted", "Denied", "Objection", "Pending"]);
});

test("our own responses with the same wording are ranked out, and the prompt says whose response to find", () => {
  const c = {
    partyRole: "PLAINTIFF",
    caseInfo: { plaintiff: "Jane Roe", defendant: "Acme Roofing, LLC" },
    timeline: [{ event: "Admit that the roof leaked in April.", number: 1, servedBy: "PLAINTIFF", status: "Pending", response: "" }],
    interrogatories: [], documentRequests: [],
    documents: [
      { id: "Our responses", tags: ["discovery"], pages: [{ rawText: "PLAINTIFF'S RESPONSES TO DEFENDANT'S FIRST REQUESTS FOR ADMISSION\nREQUEST NO. 1: Admit that the roof leaked in April.\nRESPONSE: Admitted." }] },
      { id: "Their responses", tags: ["discovery"], pages: [{ rawText: "DEFENDANT ACME ROOFING, LLC'S RESPONSES TO PLAINTIFF'S FIRST REQUESTS FOR ADMISSION\nREQUEST NO. 1: Admit that the roof leaked in April.\nRESPONSE: Denied." }] }
    ]
  };
  const pages = RF.candidatePages(c, "admissions", 0);
  assert.deepEqual(pages.map(p => p.label), ["Their responses, Pg 1"]);
  assert.equal(pages[0].from, "Defendant's responses");
  const [system, user] = RF.buildMessages(c, "admissions", 0, pages);
  assert.match(system.content, /served by the Plaintiff \(Jane Roe\), so its response was written by the Defendant \(Acme Roofing, LLC\)/);
  assert.match(user.content, /served by the Plaintiff \(Jane Roe\)/);
  assert.match(user.content, /=== Their responses, Pg 1 === \(from: Defendant's responses\)/);
});

test("a chronology fact without a served number is searched by its wording, with the answer to the complaint first", () => {
  const c = {
    partyRole: "PLAINTIFF",
    caseInfo: { plaintiff: "Jane Roe", defendant: "Ann Smith" },
    timeline: [
      { event: "Defendant gave Plaintiff written permission to sow seeds on the property.", servedBy: "PLAINTIFF", status: "Pending", response: "" },
      { event: "Plaintiff moved belongings into the bedroom.", servedBy: "PLAINTIFF", status: "Pending", response: "" }
    ],
    interrogatories: [], documentRequests: [],
    documents: [
      { id: "Answer", tags: ["answer"], pages: [
        { rawText: "DEFENDANT'S ANSWER TO THE COMPLAINT" },
        { rawText: "4. Defendant admits that she gave Plaintiff permission to sow seeds as alleged in Paragraph 4 of the Complaint." }
      ] },
      { id: "Discovery 4", tags: ["discovery"], pages: [{ rawText: "DEFENDANT'S RESPONSES TO PLAINTIFF'S INTERROGATORIES\nINTERROGATORY NO. 2: State your address.\nANSWER: 12 Elm St." }] }
    ]
  };
  assert.equal(RF.numberOf(c, "admissions", 1), 0);
  const pages = RF.candidatePages(c, "admissions", 0);
  assert.ok(pages.some(p => p.label === "Answer, Pg 2"));
  assert.ok(!pages.some(p => p.label.startsWith("Discovery 4")));
  const [system, user] = RF.buildMessages(c, "admissions", 0, pages);
  assert.match(system.content, /answer to the complaint/);
  assert.match(user.content, /^Fact from Plaintiff's chronology \(find Defendant's response\):/);
  assert.doesNotMatch(user.content, /No\. 1/);
});

test("a fact that is a complaint paragraph gets the answer's response to that paragraph by number, without the AI", () => {
  const CaseDocs = require("../modules/case-documents");
  const caseData = CaseDocs.migrate({ partyRole: "PLAINTIFF", timeline: [
    { date: "2026-03-08", event: "Plaintiff sowed agricultural seedings based on prior agreement with Defendant.", status: "Pending", servedBy: "PLAINTIFF" }
  ] });
  CaseDocs.add(caseData, { pages: [{ rawText: "COMPLAINT\nFACTS\n" + Array.from({ length: 36 }, (_, i) => `${i + 1}. Background allegation number ${i + 1} about the parties.`).join("\n") + "\n37. Plaintiff moved to the farm in 2025.\n38. Plaintiff sowed agricultural seedings based on prior agreement with Defendant.\n39. Defendant later sold the land." }] }, "complaint");
  CaseDocs.add(caseData, { pages: [{ rawText: "ANSWER" }, { rawText: "Defendant admits the allegations contained in Paragraph 38 of the Complaint, but denies that this admission establishes the claimed detrimental reliance or damages. Defendant denies Paragraph 39." }] }, "answer");
  CaseDocs.reindex(caseData);
  assert.strictEqual(RF.complaintParagraphOf(caseData, "admissions", 0), 38);
  const found = RF.byParagraph(caseData, "admissions", 0);
  assert.strictEqual(found.page, "Answer, Pg 2");
  assert.match(found.response, /Paragraph 38/);
  assert.doesNotMatch(found.response, /Paragraph 39/);
  // The AI path also puts that answer page first and names the paragraph
  const pages = RF.candidatePages(caseData, "admissions", 0);
  assert.strictEqual(pages[0].label, "Answer, Pg 2");
  assert.match(RF.buildMessages(caseData, "admissions", 0, pages)[0].content, /Paragraph 38 of the complaint/);
});

test("accepting a found response links the page it came from and Bates pages it cites, unless already cited", () => {
  const CaseDocs = require("../modules/case-documents");
  const caseData = CaseDocs.migrate({ partyRole: "PLAINTIFF", timeline: [
    { event: "Defendant received the invoice. #[Exhibit 1]", status: "Pending", servedBy: "PLAINTIFF" },
    { event: "Defendant was paid.", status: "Pending", servedBy: "PLAINTIFF" }
  ] });
  CaseDocs.add(caseData, { pages: [{ rawText: "invoice" }, { rawText: "receipt", batesNumber: "PLTF-000002" }] }, "exhibit");
  CaseDocs.add(caseData, { pages: [{ rawText: "a" }, { rawText: "b" }, { rawText: "c" }] }, "answer");
  CaseDocs.reindex(caseData);
  RF.apply(caseData, "admissions", 1, { found: true, response: "Admitted. See PLTF-000002.", status: "Admitted", page: "Answer, Pg 3" });
  assert.equal(caseData.timeline[1].event, "Defendant was paid. #[Answer, Pg 3] #[Exhibit 1, Pg 2]");
  // Exhibit 1 is already cited as a whole, so only the answer page is added
  RF.apply(caseData, "admissions", 0, { found: true, response: "Admitted, see PLTF-000002.", status: "Admitted", page: "Answer, Pg 3" });
  assert.equal(caseData.timeline[0].event, "Defendant received the invoice. #[Exhibit 1] #[Answer, Pg 3]");
  // Finding it again adds nothing
  RF.apply(caseData, "admissions", 0, { found: true, response: "Admitted.", status: "Admitted", page: "Answer, Pg 3" });
  assert.equal(caseData.timeline[0].event, "Defendant received the invoice. #[Exhibit 1] #[Answer, Pg 3]");
});

test("locateQuote finds the page a quote is on word for word, and nothing for a reworded one", () => {
  const pages = [{ label: "A, Pg 1", text: "RESPONSE: Admitted." }, { label: "A, Pg 2", text: "RESPONSE: Defendant objects as\nvague. Subject to the objection, “denied.”" }];
  assert.equal(RF.locateQuote(pages, "Defendant objects as vague. Subject to the objection, \"denied.\""), "A, Pg 2");
  assert.equal(RF.locateQuote(pages, "Defendant denies it."), "");
});

test("a response counts as word for word only when all of it is on the page, or runs onto the next page of the same document", () => {
  const RF = require("../modules/response-finder");
  const pages = [
    { label: "Discovery 1, Pg 2", text: "RESPONSE TO REQUEST NO. 4: Defendant objects to this request as overly broad. Subject to and without waiving" },
    { label: "Discovery 1, Pg 3", text: "the objection, Defendant will produce the lease." },
    { label: "Discovery 2, Pg 1", text: "the objection, Defendant admits." }
  ];
  const whole = "Defendant objects to this request as overly broad. Subject to and without waiving the objection, Defendant will produce the lease.";
  assert.strictEqual(RF.locateQuote(pages, whole), "Discovery 1, Pg 2");
  // Same start, different ending: not what the filing says
  assert.strictEqual(RF.locateQuote(pages, "Defendant objects to this request as overly broad. Subject to and without waiving the objection, Defendant will produce everything."), "");
  // The next page of another document doesn't complete a quote
  assert.strictEqual(RF.locateQuote(pages.slice(1), "will produce the lease. the objection, Defendant admits."), "");
});

test("the pages-sent fallback only offers a response that is word for word on one of them", () => {
  const pages = [
    { label: "Discovery 1, Pg 1", text: "REQUEST NO. 2: Admit the roof leaked.\nRESPONSE: Denied as stated." },
    { label: "Discovery 1, Pg 2", text: "REQUEST NO. 3: Admit you were paid.\nRESPONSE: Admitted." }
  ];
  const real = RF.verifiedReply('```json\n{"found": true, "response": "Denied as stated.", "status": "Denied", "page": "Pg 1", "reason": ""}\n```', "admissions", pages);
  assert.deepEqual([real.found, real.response, real.page], [true, "Denied as stated.", "Discovery 1, Pg 1"]);
  const thought = RF.verifiedReply('<think>it is on page 2</think>{"found": true, "response": "Admitted.", "status": "", "page": "", "reason": ""}', "admissions", pages);
  assert.deepEqual([thought.found, thought.page, thought.status], [true, "Discovery 1, Pg 2", "Admitted"]);
  const madeUp = RF.verifiedReply({ found: true, response: "Admitted that the roof leaked.", status: "Admitted", page: "Discovery 1, Pg 1", reason: "" }, "admissions", pages);
  assert.equal(madeUp.found, false);
  assert.match(madeUp.reason, /word for word/);
});

test("found: \"false\" as text is not a find", () => {
  const pages = [{ label: "Defendant's Responses, Pg 2", text: "…" }];
  assert.equal(RF.normalizeReply({ found: "false", response: "Denied.", status: "Denied", page: "Defendant's Responses, Pg 2" }, "admissions", pages).found, false);
  assert.equal(RF.normalizeReply({ found: "yes", response: "Denied.", status: "Denied", page: "Defendant's Responses, Pg 2" }, "admissions", pages).found, true);
});
