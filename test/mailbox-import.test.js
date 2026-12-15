const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../modules/mailbox-import");

const enc = s => new Uint8Array(Buffer.from(s, "latin1"));
const msg = ({ from, to, date, subject, id, reply, body }) => [
  `From ${from.replace(/.*</, "").replace(/>.*/, "")} ${date}`,
  `From: ${from}`, `To: ${to}`, `Date: ${date}`, `Subject: ${subject}`,
  id ? `Message-ID: <${id}>` : "", reply ? `In-Reply-To: <${reply}>\nReferences:\n <${reply}>` : "",
  "Content-Type: text/plain; charset=utf-8", "", body, ""
].filter(l => l !== "").join("\n").replace("\n\n", "\n") ;

function mbox() {
  const a = msg({ from: "Bob Smith <bob@example.com>", to: "Ann <ann@example.com>", date: "Mon, 3 Mar 2025 10:00:00 +0000", subject: "The truck deposit", id: "a1@x", body: "I got your $500 deposit for the truck.\n>From what I recall it was cash." });
  const b = msg({ from: "Ann <ann@example.com>", to: "Bob Smith <bob@example.com>", date: "Tue, 4 Mar 2025 09:00:00 +0000", subject: "Re: The truck deposit", id: "b2@x", reply: "a1@x", body: "Thanks Bob." });
  const c = msg({ from: "Deals <news@shop.example>", to: "ann@example.com", date: "Wed, 5 Mar 2025 09:00:00 +0000", subject: "50% off", id: "c3@x", body: "Sale today" });
  // headers and body separated by one blank line
  const fix = m => m.replace(/(Content-Type: text\/plain; charset=utf-8)\n/, "$1\n\n");
  return enc([a, b, c, a].map(fix).join("\n"));
}

test("finds each message in an mbox, also across chunk edges", () => {
  const bytes = mbox();
  const starts = M.messageStarts(bytes);
  assert.equal(starts.length, 4);
  // A chunked read with the previous byte carried finds the same starts
  const cut = starts[2] + 2;
  const two = [...M.messageStarts(bytes.subarray(0, cut)), ...M.messageStarts(bytes.subarray(cut - 4), cut - 4, bytes[cut - 5])];
  assert.deepEqual([...new Set(two)].sort((x, y) => x - y), starts);
});

test("reads emails, unquotes >From, threads replies and drops repeats", () => {
  const bytes = mbox();
  const starts = M.messageStarts(bytes);
  const emails = starts.map((s, i) => M.readEmail(bytes.subarray(s, starts[i + 1] || bytes.length), { start: s }));
  assert.equal(emails[0].subject, "The truck deposit");
  assert.match(emails[0].text, /^From what I recall/m);
  assert.equal(emails[1].inReplyTo, "<a1@x>");
  const { emails: unique, dropped } = M.dedupe(emails);
  assert.equal(dropped, 1);
  const convs = M.threads(unique);
  assert.equal(convs.length, 2);
  assert.equal(convs.find(t => t.subject === "The truck deposit").emails.length, 2);
  assert.equal(M.baseSubject("RE: Fwd: re:  Hello"), "Hello");
  assert.equal(M.fileName(emails[1]), "2025-03-04 The truck deposit.eml");
});

test("ranks conversations with the case's people and words; batches and normalizes picks", () => {
  const bytes = mbox();
  const starts = M.messageStarts(bytes);
  const emails = M.dedupe(starts.map((s, i) => M.readEmail(bytes.subarray(s, starts[i + 1] || bytes.length)))).emails;
  const caseData = {
    caseInfo: { plaintiff: "Ann Lee", defendant: "Robert Smith a/k/a Bob" },
    people: [{ name: "Robert Smith", contact: "bob@example.com", role: "Defendant" }],
    timeline: [{ date: "2025-03-03", event: "Ann paid the truck deposit" }], counts: [{ title: "Breach of contract" }]
  };
  const profile = M.caseProfile(caseData);
  const ranked = M.rank(profile, M.threads(emails));
  assert.equal(ranked.length, 1);
  assert.match(ranked[0].why, /Robert Smith/);
  assert.equal(M.rank(profile, M.threads(emails), { all: true }).length, 2);
  const convs = M.threads(emails).filter(t => t.id === ranked[0].id);
  const [batch] = M.batchesOf(profile, convs);
  assert.equal(batch.length, 2);
  const msgs = M.batchMessages(profile, batch);
  assert.match(msgs[1].content, /\[1\][\s\S]*Subject: The truck deposit/);
  const picks = M.normalizePicks({ relevant: [{ n: 1, reason: "Admits the deposit", strength: "strong" }, { n: 9, reason: "x", strength: "strong" }, { n: 1, reason: "dup", strength: "possible" }] }, batch);
  assert.equal(picks.length, 1);
  assert.equal(picks[0].e.subject, "The truck deposit");
  assert.equal(picks[0].strength, "strong");
  const loose = M.normalizePicks('{"relevant":[{"n":"Email 1","reason":"Admits the deposit","strength":"Strong"}]}', batch);
  assert.deepEqual(loose.map(x => [x.e.subject, x.strength]), [["The truck deposit", "strong"]]);
});

test("flags a lawyer or privilege wording before anything is added", () => {
  const counsel = [{ name: "Dana Cole", contact: "dana@colelaw.com", role: "Counsel" }];
  assert.match(M.privilegeHint({ from: "dana@colelaw.com", to: "ann@example.com", text: "Hi" }, counsel), /counsel Dana Cole/);
  assert.match(M.privilegeHint({ from: "x@y.com", to: "z@w.com", text: "This is attorney-client privileged." }), /attorney-client/);
  assert.equal(M.privilegeHint({ from: "bob@example.com", to: "ann@example.com", text: "Here's a draft" }), "");
});

test("a mail system's [EXT] / EXTERNAL: tag doesn't split one conversation", () => {
  const B = require("../modules/mailbox-import").baseSubject;
  for (const s of ["[EXT] Re: Lease", "RE: [EXT] Lease", "EXTERNAL: RE: Lease", "[CAUTION: outside sender] Fwd: Lease"]) assert.equal(B(s), "Lease", s);
  assert.equal(B("[Case 24-1] Lease"), "[Case 24-1] Lease", "other bracketed words are part of the subject");
});
