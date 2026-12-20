// Court orders (#1235): what an order requires, by when, and the dates it sets.
const test = require("node:test");
const assert = require("node:assert");
const OrderReader = require("../modules/order-reader");
const ToCheck = require("../modules/to-check");
const DeadlineRules = require("../modules/deadline-rules");

const ORDER = [`IN THE SUPERIOR COURT OF MADE-UP COUNTY
JANE ROE, Plaintiff, v. ACME FARMS LLC, Defendant.
Case No. 26-CV-0101

ORDER ON PLAINTIFF'S MOTION TO COMPEL

The Court has considered Plaintiff's Motion to Compel Discovery and the response.

IT IS HEREBY ORDERED that the Motion to Compel is GRANTED in part and DENIED in part.

1. Defendant shall serve full and complete answers to Interrogatories 3 through 7 within fourteen (14) days of the entry of this order.

2. Defendant shall produce the March 2025 maintenance logs on or before June 30, 2026.

3. A hearing on Plaintiff's request for fees is set for July 15, 2026 at 9:00 a.m. in Courtroom 4.`,
`SO ORDERED this 2nd day of June, 2026.

/s/ Maria L. Ortiz
Judge, Superior Court`];
const pages = ORDER.map((text, i) => ({ text, cite: `Ex. 3, Pg ${i + 1}` }));

test("reads the title, entered date, judge, ruling, two requirements and a hearing", () => {
  const r = OrderReader.readText(pages);
  assert.equal(r.fields.title, "ORDER ON PLAINTIFF'S MOTION TO COMPEL");
  assert.equal(r.fields.entered, "2026-06-02");
  assert.equal(r.quotes.entered.cite, "Ex. 3, Pg 2");
  assert.equal(r.fields.judge, "Maria L. Ortiz");
  assert.match(r.fields.outcome, /GRANTED in part and DENIED in part/);
  assert.equal(r.reqs.length, 2);
  assert.equal(r.reqs[0].who, "Defendant");
  assert.match(r.reqs[0].what, /^serve full and complete answers to Interrogatories 3 through 7/);
  assert.deepEqual(r.reqs[0].within, { days: 14, court: false, from: "entry" });
  assert.equal(r.reqs[1].due, "2026-06-30");
  assert.match(r.reqs[1].what, /maintenance logs/);
  assert.equal(r.dates.length, 1);
  assert.deepEqual([r.dates[0].what, r.dates[0].date, r.dates[0].time, r.dates[0].cite], ["Hearing", "2026-07-15", "9:00 a.m.", "Ex. 3, Pg 1"]);
  // 14 days from June 2 is June 16, 2026 (a Tuesday)
  const o = { fields: r.fields, dates: r.dates };
  assert.equal(OrderReader.due(o, r.reqs[0]), "2026-06-16");
  assert.match(OrderReader.dueHow(o, r.reqs[0]), /14 days from entry on 2026-06-02/);
});

test("a day counted from entry that lands on a weekend moves to the next court day; before the hearing uses its date", () => {
  const o = { fields: { entered: "2026-06-06" }, dates: [{ what: "Hearing", date: "2026-07-15" }] };
  assert.equal(OrderReader.due(o, { within: { days: 14, from: "entry" } }), "2026-06-22"); // June 20 is a Saturday
  assert.equal(OrderReader.due(o, { before: "hearing" }), "2026-07-15");
  assert.equal(OrderReader.due(o, { within: { days: 14, from: "service" } }), "");
  const r = OrderReader.readText([{ text: "ORDER SETTING HEARING\nThe parties shall file a joint statement at least seven days before the hearing.\nThe hearing is set for July 15, 2026.", cite: "Pg 1" }]);
  assert.equal(r.reqs.length, 1);
  assert.equal(OrderReader.due({ fields: {}, dates: r.dates }, r.reqs[0]), "2026-07-08");
});

test("every field goes to To check; only checked ones reach the calendar, cited to the order's page", () => {
  const c = {};
  const r = OrderReader.readText(pages);
  const { order } = OrderReader.add(c, r, { exhibitUid: "u3", cite: "Ex. 3", readBy: "text" });
  const items = ToCheck.pending(c).filter(x => x.kind === "order");
  assert.deepEqual(items.map(x => x.key).sort(), ["date:0", "entered", "judge", "outcome", "req:0", "req:1", "title"]);
  assert.equal(items.find(x => x.key === "req:0").value, "2026-06-16");
  assert.ok(items.slice(0, 4).every(x => x.weight === 2));
  assert.equal(OrderReader.deadlineEntries(c).length, 0);
  for (const k of ["req:0", "req:1", "date:0"]) ToCheck.right(c, `order:${order.id}:${k}`);
  const entries = OrderReader.deadlineEntries(c);
  assert.equal(entries.length, 3);
  assert.deepEqual(entries.map(e => e.due), ["2026-06-16", "2026-06-30", "2026-07-15"]);
  assert.ok(entries.every(e => /Ex\. 3, Pg 1/.test(e.rule)));
  // The deadline list picks them up
  const listed = DeadlineRules.list(c, { now: new Date("2026-06-03T12:00:00Z") }).filter(e => e.kind === "order");
  assert.equal(listed.length, 3);
  // Fixing the entered date moves the counted deadline, which is then waiting to be checked again
  ToCheck.fix(c, `order:${order.id}:entered`, "2026-06-03");
  assert.equal(OrderReader.deadlineEntries(c).length, 2);
  assert.equal(ToCheck.pending(c).find(x => x.key === "req:0").value, "2026-06-17");
  // Fixing a requirement's date sets it outright
  ToCheck.fix(c, `order:${order.id}:req:0`, "2026-06-20");
  assert.equal(order.reqs[0].due, "2026-06-20");
  assert.equal(OrderReader.deadlineEntries(c).length, 3);
});

test("the model's requirements are kept only with a quote on the page, and fill what the text missed", () => {
  const text = OrderReader.readText(pages);
  const model = OrderReader.fromModel({ title: "Order on Motion to Compel", judge: "Maria Ortiz", entered: "2026-06-02",
    quotes: [{ field: "judge", quote: "/s/ Maria L. Ortiz", page: 2 }],
    requirements: [
      { who: "Defendant", what: "produce the March 2025 maintenance logs", due: "2026-06-30", quote: "Defendant shall produce the March 2025 maintenance logs on or before June 30, 2026", page: 1 },
      { who: "Plaintiff", what: "pay costs", within_days: 10, quote: "Plaintiff shall pay costs within ten days", page: 1 }],
    dates: [{ what: "Hearing", date: "2026-07-15", time: "9:00 a.m.", quote: "A hearing on Plaintiff's request for fees is set for July 15, 2026", page: 1 }] }, pages);
  assert.equal(model.reqs.length, 1);   // the made-up "pay costs" isn't on the page
  assert.equal(model.fields.judge, "Maria Ortiz");
  assert.equal(model.fields.title, undefined);   // no quote
  const merged = OrderReader.merge(text, model);
  assert.equal(merged.reqs.length, 2);
  assert.equal(merged.dates.length, 1);
  assert.equal(merged.fields.judge, "Maria L. Ortiz");
});

test("looks like an order; the ruling for After a ruling", () => {
  assert.ok(OrderReader.looksLike(ORDER[0]));
  assert.ok(!OrderReader.looksLike("Dear tenant, your rent is due."));
  const r = OrderReader.readText(pages);
  assert.deepEqual(OrderReader.rulingFields({ fields: r.fields, cite: "Ex. 3" }), { title: "ORDER ON PLAINTIFF'S MOTION TO COMPEL", kind: "order", enteredOn: "2026-06-02", summary: r.fields.outcome });
});

test("numbered paragraphs on lines next to each other stay apart", () => {
  const r = OrderReader.readText([{ text: "ORDER\n1. Defendant shall answer within 14 days of this order.\n2. Plaintiff shall reply by 7/1/2026.\n3. The hearing is set for 7/20/2026.", cite: "Pg 1" }]);
  assert.deepEqual(r.reqs.map(q => q.what), ["answer", "reply"]);
  assert.equal(r.dates.length, 1);
  assert.match(OrderReader.dueHow({ fields: { entered: "2026-06-06" } }, { within: { days: 14, from: "entry" } }), /2026-06-20 is a Saturday, so it moves/);
});
