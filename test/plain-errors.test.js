// Form messages written for the agent ("askedOn should be YYYY-MM-DD.") are reworded for a person.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { forPerson } = require("../modules/plain-errors");

test("a missing date, month or field is asked for in plain words", () => {
  const cases = {
    "date should be YYYY-MM-DD.": "Enter the date.",
    "Date should be YYYY-MM-DD.": "Enter the date.",
    "The date should be YYYY-MM-DD.": "Enter the date.",
    "Dates should be YYYY-MM-DD.": "Enter the date.",
    "on should be YYYY-MM-DD.": "Enter the date.",
    "on (the date) should be YYYY-MM-DD.": "Enter the date.",
    "askedOn should be YYYY-MM-DD.": "Enter the date: asked on.",
    "preneed.paidOn should be YYYY-MM-DD.": "Enter the date: paid on.",
    "Payment date should be YYYY-MM-DD.": "Enter the payment date.",
    "The start date should be YYYY-MM-DD.": "Enter the start date.",
    "weekOf should be YYYY-MM-DD (the first day of the week billed).": "Enter the date: week of (the first day of the week billed).",
    "month should be YYYY-MM.": "Enter the month.",
    "period should be YYYY-MM (the month of the paycheck).": "Enter the month (the month of the paycheck).",
    "noticeAt should be YYYY-MM-DDTHH:MM.": "Enter the date and time of the notice.",
    "Give the date as YYYY-MM-DD.": "Enter the date.",
    "Give the first and last day off as YYYY-MM-DD.": "Enter the first and last day off.",
    "Enter the bill date as YYYY-MM-DD.": "Enter the bill date.",
    "note is required.": "Fill in: note.",
    "returnedOn is required.": "Fill in: returned on.",
    "When was it paid? (YYYY-MM-DD)": "When was it paid?",
    "The date on the notice (YYYY-MM-DD).": "The date on the notice.",
    "When did it happen? Use YYYY-MM-DD.": "When did it happen?"
  };
  for (const [from, to] of Object.entries(cases)) assert.equal(forPerson(from), to, from);
});

test("every other message is left exactly as it is", () => {
  for (const same of ["Saved.", "What happened is required.", "Amount is required.", "Write the fact first.", "That date is before the incident.", "The file is named 2026-01-02.pdf", ""]) assert.equal(forPerson(same), same);
  assert.equal(forPerson(undefined), undefined);
  assert.equal(forPerson(null), null);
  const node = { text: "x" };
  assert.equal(forPerson(node), node);
});

test("every date message the modules write for the agent comes out without the format in it", () => {
  const dir = path.join(__dirname, "..", "modules");
  const seen = new Set();
  for (const file of fs.readdirSync(dir).filter(f => f.endsWith(".js"))) {
    for (const m of fs.readFileSync(path.join(dir, file), "utf8").matchAll(/"((?:[^"\n]*should be|(?:Enter|Give) [^"\n]* as) YYYY-MM[^"\n]*\.)"/g)) seen.add(m[1]);
  }
  assert.ok(seen.size > 30, `found ${seen.size}`);
  for (const message of seen) {
    const out = forPerson(message);
    assert.doesNotMatch(out, /YYYY/, message);
    assert.match(out, /^Enter the /, message);
    assert.doesNotMatch(out, /[a-z][A-Z]/, `${message} → ${out}`);   // no fieldName left in it
  }
});

test("a field named as the code names it is said in words", () => {
  assert.strictEqual(forPerson("termDays is the number of days until it's due, like 14."), "Term days: number of days until it's due, like 14.");
  assert.strictEqual(forPerson("rollovers is a count, like 3."), "rollovers is a count, like 3.");
  assert.strictEqual(forPerson("finderFee is a percent from 0 to 100."), "Finder fee: percent from 0 to 100.");
  assert.strictEqual(forPerson("noticeBy is a month and day, MM-DD (for example 03-01)."), "Notice by: month and day (for example 03-01).");
  assert.strictEqual(forPerson("state is a two-letter code, like GA."), "Enter the state as two letters, like GA.");
  assert.strictEqual(forPerson("from and to are two different people: me or a roommate id like P1."), "Pick two different people.");
  assert.strictEqual(forPerson("SuperSuit is a private records app."), "SuperSuit is a private records app.");
});
