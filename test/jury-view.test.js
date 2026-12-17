const test = require("node:test");
const assert = require("node:assert");
const J = require("../modules/jury-view");

test("jury view: warnings, motion and order (#761)", () => {
  const c = { exhibits: [{ name: "Fence line.jpg" }, { name: "Survey.pdf" }] };
  let w = J.warnings(c);
  assert.ok(w.some(x => /Name the place/.test(x)));
  assert.ok(w.some(x => /1 photo, video or diagram exhibit;/.test(x)));
  assert.ok(w.some(x => /legal advice/.test(x)));
  J.set(c, { place: "the shared fence line", address: "12 Oak St", why: "The slope can't be judged from photos.", changed: "A new shed was built in 2026", logistics: { transport: "Court van", nope: "x" } });
  assert.equal(J.state(c).logistics.nope, undefined);
  w = J.warnings(c);
  assert.ok(w.some(x => /Plan the logistics/.test(x) && /court reporter/.test(x) && !/how the jury gets there/.test(x)));
  assert.ok(w.some(x => /has changed/.test(x)));
  assert.match(J.set(c, { filedOn: "soon" }).error, /YYYY/);
  const m = J.motionHtml(c, { party: "Defendant" });
  assert.match(m, /Defendant asks the Court to allow the jury to view the shared fence line, located at 12 Oak St/);
  assert.match(m, /<li>How the jury gets there and back: Court van<\/li>/);
  assert.match(m, /A new shed/);
  assert.match(J.orderHtml(c), /instruct the jury on how the place has changed/);
  J.set(c, { ruling: "weird" });
  assert.equal(J.state(c).ruling, "");
});
