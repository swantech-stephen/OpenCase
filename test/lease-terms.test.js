// Lease key terms (#1190)
const test = require("node:test");
const assert = require("node:assert");
const L = require("../modules/lease-terms");
const mods = { LeaseBreak: require("../modules/lease-break"), SecurityDeposit: require("../modules/security-deposit"), TenantRepairs: require("../modules/tenant-repairs"), RentIncrease: require("../modules/rent-increase"), LandlordEntry: require("../modules/landlord-entry") };

const PAGES = [
  { cite: "Exhibit 3, Pg 1", text: "RESIDENTIAL LEASE AGREEMENT\nThis Lease is made between Hilltop Properties LLC (\"Landlord\") and Jordan Rivera (\"Tenant\").\n1. PREMISES. Landlord rents to Tenant the dwelling located at 412 Oak Street, Apt 3, Springfield for use as a residence.\n2. TERM. The term begins on August 1, 2026 and ends on July 31, 2027.\n3. RENT. Tenant shall pay monthly rent of $1,450.00, due on or before the 1st day of each month.\n4. LATE FEE. If rent is not paid by the 5th, Tenant shall pay a late fee of $75." },
  { cite: "Exhibit 3, Pg 2", text: "5. SECURITY DEPOSIT. Tenant has paid a security deposit of $1,450.00.\n6. REPAIRS. Landlord shall maintain the plumbing, heating and electrical systems in good repair. Tenant shall promptly report needed repairs.\n7. ENTRY. Landlord may enter the premises with 24 hours notice, except in an emergency.\n8. PETS. No pets are allowed without Landlord's written consent.\n9. END OF TERM. Either party may end this Lease at the end of the term by giving sixty (60) days written notice. If neither does, the Lease continues month-to-month." }
];

test("isoDate and clean handle the ways a lease writes dates, money and days", () => {
  assert.equal(L.isoDate("August 1st, 2026"), "2026-08-01");
  assert.equal(L.isoDate("Sept. 3, 2026"), "2026-09-03");
  assert.equal(L.isoDate("3 March 2027"), "2027-03-03");
  assert.equal(L.isoDate("7/31/27"), "2027-07-31");
  assert.deepEqual(L.clean("rent", "$1,450.00"), { value: 145000 });
  assert.match(L.clean("dueDay", "45").error, /day of the month/);
  assert.match(L.clean("nope", "x").error, /No term/);
});

test("readText finds each term with its quote and page", () => {
  const t = L.readText(PAGES);
  const v = k => t[k] && t[k].value;
  assert.equal(v("landlord"), "Hilltop Properties LLC");
  assert.equal(v("tenant"), "Jordan Rivera");
  assert.equal(v("address"), "412 Oak Street, Apt 3, Springfield");
  assert.equal(v("start"), "2026-08-01");
  assert.equal(v("end"), "2027-07-31");
  assert.equal(v("rent"), 145000);
  assert.equal(v("dueDay"), 1);
  assert.match(v("lateFee"), /late fee of \$75/);
  assert.equal(v("deposit"), 145000);
  assert.equal(t.deposit.cite, "Exhibit 3, Pg 2");
  assert.equal(v("noticeToEnd"), 60);
  assert.match(v("repairs"), /plumbing/);
  assert.match(v("entry"), /24 hours/);
  assert.match(v("pets"), /No pets/);
  assert.match(v("renewal"), /month-to-month/);
  assert.equal(t.rent.cite, "Exhibit 3, Pg 1");
  assert.match(t.rent.quote, /monthly rent of \$1,450\.00/);
});

test("fromModel keeps a term only if its quote is in the lease, and takes the page that holds it", () => {
  const t = L.fromModel({ terms: [
    { key: "rent", value: "$1,450", quote: "Tenant shall pay monthly rent of $1,450.00", page: 2 },
    { key: "pets", value: "Cats allowed", quote: "Cats are welcome.", page: 2 },
    { key: "dueDay", value: "1", quote: "due on or before the 1st day of each month" },
    { key: "bogus", value: "x", quote: "y" }
  ] }, PAGES);
  assert.deepEqual(Object.keys(t).sort(), ["dueDay", "rent"]);
  assert.equal(t.rent.cite, "Exhibit 3, Pg 1");
  assert.equal(t.rent.value, 145000);
});

test("confirm, fill the renter tools where empty, the calendar, and ask", () => {
  const c = { leaseBreak: { landlord: "Already Typed" } };
  L.setReading(c, { exhibitUid: "u1", cite: "Exhibit 3", terms: L.readText(PAGES) });
  assert.match(L.setTerm(c, "end", { value: "not a date" }).error, /date/);
  L.setTerm(c, "tenant", { value: "" });
  assert.equal(L.read(c).terms.tenant, undefined);
  assert.deepEqual(L.fills(c, mods), {}, "nothing fills before it's confirmed");
  L.setTerm(c, "start", { value: "2027-09-01" });
  assert.match(L.confirm(c).error, /ends before it starts/);
  L.setTerm(c, "start", { value: "2026-08-01" });
  assert.ok(L.confirm(c, { today: "2026-08-02" }).lease.confirmed);
  assert.match(L.setTerm(c, "rent", { value: 1 }).error, /Undo/);
  // A confirmed lease isn't replaced by reading again
  assert.ok(L.setReading(c, { terms: {} }).kept);

  const r = L.apply(c, mods);
  assert.deepEqual(r.errors, []);
  assert.equal(c.leaseBreak.landlord, "Already Typed", "a field the person typed isn't overwritten");
  assert.equal(mods.LeaseBreak.read(c).leaseEnd, "2027-07-31");
  assert.equal(mods.LeaseBreak.read(c).noticeDays, 60);
  assert.equal(mods.LeaseBreak.read(c).rent, 145000);
  assert.equal(mods.SecurityDeposit.read(c).amount, 145000);
  assert.equal(mods.TenantRepairs.read(c).property, "412 Oak Street, Apt 3, Springfield");
  assert.equal(mods.RentIncrease.read(c).oldRent, 145000);
  assert.equal(mods.LandlordEntry.read(c).noticeHours, 24);
  assert.deepEqual(L.fills(c, mods), {}, "filling twice changes nothing");

  const d = L.deadlineEntries(c, { today: "2026-08-02" });
  assert.deepEqual(d.map(x => [x.id, x.due]), [["lease-notice", "2027-06-01"], ["lease-end", "2027-07-31"]]);
  assert.match(d[0].rule, /Exhibit 3, Pg 2/);

  const a = L.ask(c, "can I have a dog?", PAGES);
  assert.equal(a[0].term, "Pets");
  assert.match(a[0].quote, /No pets/);
  assert.ok(L.ask(c, "what about the late fee", PAGES).some(x => /late fee/.test(x.quote)));
  L.unconfirm(c);
  assert.deepEqual(L.deadlineEntries(c), []);
});
