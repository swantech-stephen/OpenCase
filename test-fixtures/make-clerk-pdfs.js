// Writes two small text-only PDFs (no dependencies) for trying out "Find dates" on clerk documents:
// a Notice of Hearing and a Scheduling Order, both with a real text layer.
// Usage: node test-fixtures/make-clerk-pdfs.js [output-folder]
const fs = require("node:fs");
const path = require("node:path");
const { makePdf } = require("./make-answer-pdf");

const NOTICE_OF_HEARING = [[
  "IN THE STATE COURT OF COBB COUNTY",
  "STATE OF GEORGIA",
  "",
  "HARBOR LINE LANDSCAPING, LLC, Plaintiff,   v.   CRESTVIEW PROPERTY MANAGEMENT, INC., Defendant.",
  "Civil Action File No. 26-A-05678",
  "",
  "NOTICE OF HEARING",
  "",
  "TO: Avery Brooks, Esq., Counsel for Defendant",
  "",
  "PLEASE TAKE NOTICE that Defendant's Motion to Dismiss will be heard before the",
  "Honorable Dana Whitfield on October 20, 2026 at 9:30 a.m. in Courtroom 3B, Cobb County",
  "Justice Center, 70 Haynes Street, Marietta, Georgia.",
  "",
  "Plaintiff's response to the motion shall be filed on or before October 6, 2026.",
  "",
  "Filed in Office this 15th day of September, 2026.",
  "",
  "CERTIFICATE OF SERVICE",
  "I hereby certify that I served a copy of this notice by mail on September 16, 2026."
]];

const SCHEDULING_ORDER = [[
  "IN THE STATE COURT OF COBB COUNTY",
  "STATE OF GEORGIA",
  "",
  "Civil Action File No. 26-A-05678",
  "",
  "SCHEDULING ORDER",
  "",
  "IT IS HEREBY ORDERED that Defendant shall file an answer within thirty (30) days",
  "after service of the Complaint. The parties shall complete all discovery on or before",
  "March 31, 2027. Dispositive motions shall be filed no later than April 30, 2027."
], [
  "A pretrial conference will be held on May 20, 2027 at 1:30 p.m. This case is set for",
  "jury trial on June 7, 2027 at 9:00 a.m. in Courtroom 4A.",
  "",
  "Responses to any motion shall be served within 14 days of the date of this order.",
  "",
  "SO ORDERED this 3rd day of November, 2026."
]];

if (require.main === module) {
  const dir = path.resolve(process.argv[2] || __dirname);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "sample-notice-of-hearing.pdf"), makePdf(NOTICE_OF_HEARING));
  fs.writeFileSync(path.join(dir, "sample-scheduling-order.pdf"), makePdf(SCHEDULING_ORDER));
  console.log(`Wrote sample-notice-of-hearing.pdf and sample-scheduling-order.pdf to ${dir}`);
}

module.exports = { NOTICE_OF_HEARING, SCHEDULING_ORDER };
