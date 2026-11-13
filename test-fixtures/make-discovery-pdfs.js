// Writes two small text-only PDFs (no dependencies) for trying out "Ingest" on discovery documents:
// a set of interrogatories, requests for production and requests for admission served by the defendant, and
// the defendant's answers to the plaintiff's interrogatories. Both have a real text layer.
// Usage: node test-fixtures/make-discovery-pdfs.js [output-folder]
const fs = require("node:fs");
const path = require("node:path");
const { makePdf } = require("./make-answer-pdf");

const CAPTION = [
  "IN THE STATE COURT OF COBB COUNTY",
  "STATE OF GEORGIA",
  "",
  "HARBOR LINE LANDSCAPING, LLC, Plaintiff,   v.   CRESTVIEW PROPERTY MANAGEMENT, INC., Defendant.",
  "Civil Action File No. 26-A-05678",
  ""
];

const DISCOVERY_REQUESTS = [
  [
    ...CAPTION,
    "DEFENDANT'S FIRST INTERROGATORIES, REQUESTS FOR PRODUCTION OF DOCUMENTS",
    "AND REQUESTS FOR ADMISSION TO PLAINTIFF",
    "",
    "COMES NOW Defendant and, pursuant to O.C.G.A. 9-11-33, 9-11-34 and 9-11-36, requests that",
    "Plaintiff respond to the following within thirty (30) days of service.",
    "",
    "DEFINITIONS",
    "1. \"Agreement\" means the Landscaping Services Agreement dated March 3, 2026.",
    "2. \"Property\" means Crestview Commons.",
    "",
    "INTERROGATORIES",
    "INTERROGATORY NO. 1: Identify every person who performed landscaping services at the",
    "Property in April 2026, and state the dates on which each person worked.",
    "INTERROGATORY NO. 2: State the basis for your claim that five invoices totaling $48,500",
    "are due, including how each invoice amount was calculated.",
    "INTERROGATORY NO. 3: Describe every complaint you received about the quality of the work",
    "performed at the Property, including the persons identified in Interrogatory No. 1."
  ],
  [
    "REQUESTS FOR PRODUCTION",
    "REQUEST NO. 1: All invoices issued to Defendant under the Agreement in 2026.",
    "REQUEST NO. 2: All communications between you and Defendant's property manager about",
    "the Property from March 3, 2026 to the present.",
    "",
    "REQUESTS FOR ADMISSION",
    "REQUEST NO. 1: Admit that you did not perform any services at the Property after",
    "July 22, 2026.",
    "REQUEST NO. 2: Admit that Invoice #1042 was sent more than 30 days after the April",
    "services were completed.",
    "",
    "Respectfully submitted this 12th day of October, 2026.",
    "Avery Brooks, Esq., Counsel for Defendant",
    "",
    "CERTIFICATE OF SERVICE",
    "I hereby certify that I served a copy of the foregoing on Plaintiff by mail on October 12, 2026."
  ]
];

const INTERROGATORY_ANSWERS = [[
  ...CAPTION,
  "DEFENDANT'S ANSWERS TO PLAINTIFF'S FIRST SET OF INTERROGATORIES",
  "",
  "COMES NOW Defendant and answers Plaintiff's First Set of Interrogatories as follows:",
  "",
  "INTERROGATORY NO. 1: Identify each person who assisted in answering these interrogatories,",
  "including their full name, address, telephone number, and relationship to Defendant.",
  "ANSWER: Lena Crest, Property Manager, 400 Commons Way, Marietta, Georgia, with the",
  "assistance of counsel.",
  "",
  "INTERROGATORY NO. 2: Identify all persons known to Defendant who have personal knowledge of",
  "any facts, circumstances, or events alleged in the pleadings, specifying the substance of",
  "their knowledge.",
  "ANSWER: Lena Crest, who managed the Property and received the invoices, and Marcus Dell,",
  "who inspected the grounds in June 2026.",
  "",
  "INTERROGATORY NO. 3: Identify all written communications, electronic records, text messages,",
  "emails, or notes between Plaintiff and Defendant regarding the subject matter of this action.",
  "OBJECTION: Defendant objects that this interrogatory is overbroad and unduly burdensome.",
  "",
  "VERIFICATION",
  "I swear that the foregoing answers are true. This 9th day of November, 2026.",
  "Lena Crest"
]];

module.exports = { DISCOVERY_REQUESTS, INTERROGATORY_ANSWERS };

if (require.main === module) {
  const folder = process.argv[2] || __dirname;
  const files = {
    "sample-discovery-requests.pdf": DISCOVERY_REQUESTS,
    "sample-interrogatory-answers.pdf": INTERROGATORY_ANSWERS
  };
  Object.entries(files).forEach(([name, pages]) => {
    const target = path.join(folder, name);
    fs.writeFileSync(target, makePdf(pages));
    console.log(`Wrote ${target}`);
  });
}
