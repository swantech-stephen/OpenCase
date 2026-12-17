// Before you send (#619): the rules, the AI merge and rewrites.
const test = require("node:test");
const assert = require("node:assert");
const O = require("../modules/outgoing-check");

const kinds = flags => flags.map(f => f.kind);

test("a polite, factual letter has nothing flagged", () => {
  const f = O.check("Dear Mr. Lee,\n\nPlease send the lease and the sale notice by May 3. I am available to talk on Tuesday.\n\nSincerely,\nAnn");
  assert.deepStrictEqual(f, []);
  assert.match(O.summary(f), /Nothing flagged/);
});

test("admissions, threats, insurance, private advice and tone are each flagged", () => {
  const text = "I admit I never read the lease. If you don't pay, I will press charges and go to the media. Your insurance company will pay for this anyway. My lawyer said you have no case. You people are LIARS AND CHEATS!!";
  const f = O.check(text);
  assert.deepStrictEqual([...new Set(kinds(f))], ["admission", "threat", "insurance", "privileged", "tone"]);
  assert.ok(f.every(x => text.includes(x.sentence)));
  assert.ok(f.find(x => x.kind === "threat").rewrite);
});

test("a settlement figure is flagged unless the letter is marked as a settlement communication", () => {
  const offer = "I would accept $4,500 to settle this.";
  assert.deepStrictEqual(kinds(O.check(offer)), ["settlement"]);
  assert.deepStrictEqual(kinds(O.check(`CONFIDENTIAL SETTLEMENT COMMUNICATION (FRE 408)\n\n${offer}`)), []);
  assert.deepStrictEqual(kinds(O.check("The unit held $4,500 of furniture.")), []);
});

test("calm takes out insults and shouting, or gives null when nothing is left to change", () => {
  assert.strictEqual(O.calm("You are incompetent and the sale was WRONG!!"), "You are and the sale was wrong.");
  assert.strictEqual(O.calm("The sale was on March 3."), null);
});

test("sentences skip greetings and keep abbreviations together", () => {
  const s = O.sentences("Dear Mr. Lee,\nI spoke to Dr. Ray at 5 p.m. on Monday. She agreed.\nRegards,").map(x => x.text);
  assert.deepStrictEqual(s, ["I spoke to Dr. Ray at 5 p.m. on Monday.", "She agreed."]);
});

test("AI flags are kept only when the sentence is really in the letter, and merge without duplicates", () => {
  const text = "The gate code was changed on March 1. I admit I owed two months.";
  const rules = O.check(text);
  const merged = O.normalize({ flags: [
    { sentence: "The gate code was changed on March 1.", kind: "admission", why: "We say the code was never changed.", rewrite: "" },
    { sentence: "I admit I owed two months.", kind: "admission", why: "dup", rewrite: "" },
    { sentence: "Something the letter never says.", kind: "tone", why: "made up", rewrite: "" },
    { sentence: "x", kind: "nonsense", why: "", rewrite: "" }
  ] }, text, rules);
  assert.strictEqual(merged.length, 2);
  assert.deepStrictEqual(merged.map(f => f.source).sort(), ["ai", "rules"]);
  assert.strictEqual(merged.find(f => f.source === "ai").rewrite, null);
});

test("applyRewrite replaces a sentence, even across a line break, or removes it", () => {
  assert.strictEqual(O.applyRewrite("A. You are a liar!! B.", "You are a liar!!", "That isn't accurate."), "A. That isn't accurate. B.");
  assert.strictEqual(O.applyRewrite("A. I admit\nit. B.", "I admit it.", ""), "A. B.");
  assert.strictEqual(O.applyRewrite("Unchanged.", "Missing.", "x"), "Unchanged.");
});

test("the model is told the writer's side and the disputed facts", () => {
  const m = O.buildMessages("Hello.", { partyRole: "DEFENDANT", caseInfo: { plaintiff: "Harbor", defendant: "Stone" }, timeline: [{ date: "2026-03-01", event: "Rent was paid.", status: "Denied" }] });
  assert.match(m[1].content, /defendant in Harbor v\. Stone/);
  assert.match(m[1].content, /Rent was paid\. \[Denied\]/);
  assert.strictEqual(O.SCHEMA.properties.flags.items.properties.kind.enum.length, Object.keys(O.KINDS).length);
});
