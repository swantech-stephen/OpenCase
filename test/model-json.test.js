// ModelJSON: the JSON in a small model's reply, found and repaired without changing the text it carries
const test = require("node:test");
const assert = require("node:assert");
const J = require("../modules/model-json");

test("plain JSON, thinking, prose and code fences around it", () => {
  assert.deepEqual(J.parse('{"a":1}'), { a: 1 });
  assert.deepEqual(J.parse('<think>The user wants {x}.</think>\n{"a":1}'), { a: 1 });
  assert.deepEqual(J.parse('Okay.</think>{"a":1}'), { a: 1 });
  assert.deepEqual(J.parse('Here it is:\n```json\n{"a":1}\n```\nHope that helps! {not json}'), { a: 1 });
  assert.deepEqual(J.parse('Sure: {"a":{"b":[1,2]}} Note: use {braces} carefully.'), { a: { b: [1, 2] } });
  assert.deepEqual(J.parse('[{"n":1},{"n":2}]'), [{ n: 1 }, { n: 2 }]);
});

test("small-model mistakes are repaired; a line break inside a string stays a line break", () => {
  assert.deepEqual(J.parse('{"items":[1,2,],}'), { items: [1, 2] });
  assert.deepEqual(J.parse('{"quote":"Defendant denies\nthe allegations.\tYes"}'), { quote: "Defendant denies\nthe allegations.\tYes" });
  assert.deepEqual(J.parse('{“quote”: “He said "no" twice”}'), { quote: 'He said "no" twice' });
  assert.deepEqual(J.parse('{"a": 1, // the count\n "b": /* note */ "x // not a comment"}'), { a: 1, b: "x // not a comment" });
  assert.deepEqual(J.parse('{"a":"brace } and ] in text"}'), { a: "brace } and ] in text" });
});

test("a reply cut off mid-list keeps the items that finished, never half of one", () => {
  const r = J.read('{"votes":[{"claim":"Count 1","finding":"proven"},{"claim":"Count 2","finding":"not_pro');
  assert.equal(r.complete, false);
  assert.deepEqual(r.value, { votes: [{ claim: "Count 1", finding: "proven" }] });
  assert.deepEqual(J.parse('{"items":["a","b","c'), { items: ["a", "b"] });
  assert.throws(() => J.parse('{"items":[{"text":"x","quote":"part'), SyntaxError, "half an item is never kept");
  assert.equal(J.read('{"question":"When did'), null, "nothing finished: no value");
  assert.equal(J.read('{"a":1}').complete, true);
});

test("no JSON at all throws, so the caller can ask again", () => {
  assert.throws(() => J.parse("I can't help with that."), SyntaxError);
  assert.throws(() => J.parse(""), SyntaxError);
  assert.equal(J.firstJSON("no json"), "no json");
  assert.equal(J.firstJSON('x {"a":1,} y'), '{"a":1}');
});

test("a valid reply whose text holds a code fence is read as sent", () => {
  const reply = JSON.stringify({ quote: "See:\n```\nexhibit\n```\nend" });
  assert.deepEqual(J.parse(reply), { quote: "See:\n```\nexhibit\n```\nend" });
});

test("the document browser's reader: a reply cut off inside its list keeps its finished items", () => {
  const D = require("../modules/doc-browser");
  assert.deepEqual(D.jsonIn('{"items":[{"x":1},{"x":2'), { items: [{ x: 1 }] });
  assert.deepEqual(D.jsonIn('{"a":[1,2,],}'), { a: [1, 2] });
  assert.deepEqual(D.jsonIn('a {"x":1} b {"y":2}'), { x: 1 });
  assert.equal(D.jsonIn("nothing"), null);
});
