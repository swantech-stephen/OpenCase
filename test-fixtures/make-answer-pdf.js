// Writes a small text-only PDF (no dependencies) for trying out "Read the answer".
// Usage: node test/fixtures/make-answer-pdf.js [output.pdf]
// The pages are plain Helvetica text with a real text layer, the same as an answer exported from Word.
const fs = require("node:fs");
const path = require("node:path");

const ANSWER_PAGES = [
  [
    "IN THE STATE COURT OF COBB COUNTY",
    "STATE OF GEORGIA",
    "",
    "HARBOR LINE LANDSCAPING, LLC, Plaintiff,   v.   CRESTVIEW PROPERTY MANAGEMENT, INC., Defendant.",
    "Civil Action File No. 26-A-05678",
    "",
    "DEFENDANT'S ANSWER AND DEFENSES",
    "",
    "COMES NOW Defendant and answers the Complaint as follows:",
    "",
    "FIRST DEFENSE",
    "The Complaint fails to state a claim upon which relief can be granted.",
    "",
    "SECOND DEFENSE",
    "Plaintiff's claims are barred in whole or in part by waiver.",
    "",
    "RESPONSES TO THE ALLEGATIONS",
    "1. Defendant admits that on March 3, 2026 the parties signed a Landscaping Services",
    "Agreement for the Crestview Commons property at $9,700 per month.",
    "2. Defendant is without knowledge or information sufficient to form a belief as to the",
    "truth of the allegation that Plaintiff completed April services and issued Invoice #1042,",
    "and therefore denies the same."
  ],
  [
    "3. Defendant admits that it received a letter dated July 15, 2026 from Plaintiff, but",
    "denies that five invoices totaling $48,500 are due.",
    "4. Defendant denies that its property manager's July 22, 2026 email was the first time it",
    "raised concerns about the quality of the work.",
    "5. Defendant objects to the allegation that it terminated the Agreement without the",
    "notice required by Section 9 as vague and as calling for a legal conclusion.",
    "",
    "RESPONSE TO COUNT I (BREACH OF CONTRACT, UNPAID INVOICES)",
    "Defendant denies Count I. Defendant further states that the work did not meet the standard",
    "required by the Agreement, and that Plaintiff's claim is barred by the failure of consideration.",
    "",
    "RESPONSE TO COUNT II (BREACH OF CONTRACT, TERMINATION)",
    "Defendant denies Count II. Defendant further states that Plaintiff's own prior material",
    "breach excused any further notice.",
    "",
    "Respectfully submitted this 14th day of September, 2026.",
    "Avery Brooks, Esq., Counsel for Defendant"
  ]
];

function escapePdf(text) {
  return text.replace(/[\\()]/g, ch => "\\" + ch);
}

/** pages: array of arrays of text lines. Returns a Buffer. */
function makePdf(pages) {
  const objects = [];
  const add = (body) => { objects.push(body); return objects.length; };

  const catalog = add("");   // 1, filled in below
  const tree = add("");      // 2
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");

  const kids = pages.map(lines => {
    const body = ["BT", "/F1 11 Tf", "14 TL", "56 740 Td", ...lines.map(l => `(${escapePdf(l)}) Tj T*`), "ET"].join("\n");
    const content = add(`<< /Length ${Buffer.byteLength(body)} >>\nstream\n${body}\nendstream`);
    return add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 612 792] /Contents ${content} 0 R /Resources << /Font << /F1 ${font} 0 R >> >> >>`);
  });

  objects[catalog - 1] = `<< /Type /Catalog /Pages ${tree} 0 R >>`;
  objects[tree - 1] = `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;

  let out = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach(off => { out += `${String(off).padStart(10, "0")} 00000 n \n`; });
  out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

module.exports = { ANSWER_PAGES, makePdf };

if (require.main === module) {
  const target = process.argv[2] || path.join(__dirname, "sample-answer.pdf");
  fs.writeFileSync(target, makePdf(ANSWER_PAGES));
  console.log(`Wrote ${target}`);
}
