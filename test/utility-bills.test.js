const test = require("node:test");
const assert = require("node:assert");
const U = require("../modules/utility-bills");
const R = require("../modules/deadline-rules");

// Made-up bills
const power = (date, from, to, prev, cur, type, extra = "") => [{ cite: `Power ${date}, Pg 1`, text: `Prairie Electric Cooperative\nAccount Number: 0042-118-552\nBill Date: ${date}\nService Period: ${from} - ${to}\nPrevious Reading: ${prev}\nCurrent Reading: ${cur}\n${type} Reading\nTotal Usage: ${(cur - prev).toLocaleString("en-US")} kWh\nEnergy Charge   $${((cur - prev) * 0.12).toFixed(2)}\nCustomer Charge   $25.00\n${extra}Amount Due: $${((cur - prev) * 0.12 + 25).toFixed(2)}\nDue Date: ${to.replace(/\/\d+\//, "/28/")}` }];
const WATER = [{ cite: "Water bill, Pg 1", text: `Town of Elm Creek Water Department\nAccount #: 7781\nStatement Date: 03/02/2027\nService from 01/30/2027 to 02/28/2027\nUsage: 4,200 gallons\nWater Service   $38.40\nSewer Service   $41.10\nPast Due Amount: $122.00\nTotal Amount Due: $201.50\nDue Date: 03/20/2027\nYour service will be disconnected on or after March 27, 2027 if the past due amount is not paid.` }];

test("reads a power bill and a water bill with a disconnection date", () => {
  const p = U.readText(power("01/05/2027", "12/03/2026", "01/02/2027", 52100, 52900, "Actual"));
  assert.deepStrictEqual([p.fields.provider, p.fields.service, p.fields.account, p.fields.periodTo, p.fields.usage, p.fields.unit, p.fields.readingType, p.fields.amountDue], ["Prairie Electric Cooperative", "electric", "8552", "2027-01-02", 800, "kWh", "actual", 12100]);
  assert.deepStrictEqual(p.charges.map(c => [c.label, c.amount]), [["Energy Charge", 9600], ["Customer Charge", 2500]]);
  const w = U.readText(WATER);
  assert.deepStrictEqual([w.fields.service, w.fields.account, w.fields.usage, w.fields.unit, w.fields.pastDue, w.fields.amountDue, w.fields.dueDate, w.fields.disconnectOn], ["water", "7781", 4200, "gallons", 12200, 20150, "2027-03-20", "2027-03-27"]);
  assert.match(w.quotes.disconnectOn.quote, /disconnected on or after March 27, 2027/);
  const c = {}; U.add(c, w, { exhibitUid: "w", cite: "Exhibit 9" });
  const d = R.list(c, { now: new Date("2027-03-05T12:00:00Z") }).filter(e => e.id === "ub-UB1");
  assert.strictEqual(d.length, 1);
  assert.strictEqual(d[0].due, "2027-03-27");
  assert.deepStrictEqual(U.toShutoff(c.utilityBills[0]), { utility: "Town of Elm Creek Water Department", service: "water", account: "ending 7781", pastDue: 12200, noticeOn: "2027-03-02", shutoffOn: "2027-03-27" });
  // Once Utility shutoff has the date, it isn't on the calendar twice
  c.utilityShutoff = { shutoffOn: "2027-03-27" };
  assert.strictEqual(U.deadlineEntries(c, { today: "2027-03-05" }).length, 0);
});

test("across bills: a usage jump, estimated readings in a row, a new charge", () => {
  const bills = [
    power("01/05/2027", "12/03/2026", "01/02/2027", 52100, 52900, "Actual"),
    power("02/05/2027", "01/02/2027", "02/02/2027", 52900, 53700, "Estimated"),
    power("03/05/2027", "02/02/2027", "03/02/2027", 53700, 55300, "Estimated", "Meter Access Fee   $15.00\n")
  ].map((p, i) => ({ id: `UB${i + 1}`, cite: `B${i + 1}`, ...U.readText(p) }));
  assert.strictEqual(U.accounts(bills).length, 1);
  const { months, points } = U.analyze(bills.reverse());
  assert.deepStrictEqual(months.map(m => [m.month, m.usage, m.estimated]), [["2027-01", 800, false], ["2027-02", 800, true], ["2027-03", 1600, true]]);
  assert.deepStrictEqual(points.map(p => p.kind), ["jump", "estimated", "charge"]);
  assert.match(points[0].what, /Usage in 2027-03 \(1,600 kWh\) is 100% more than the average of the 2 months before it/);
  assert.match(points[1].what, /estimated 2 months in a row \(2027-02, 2027-03\)/);
  assert.match(points[2].what, /“Meter Access Fee” \(\$15\.00\) is on the 2027-03 bill but not on earlier ones/);
});
