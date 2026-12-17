const test = require("node:test");
const assert = require("node:assert");
const M = require("../modules/mock-trial");
const Demo = require("../modules/demo-cases");

const demo = () => JSON.parse(JSON.stringify(Demo.DEMO_CASES.pigs.data));
const ballot = (finding, conf = 4, extra = {}) => ({ votes: [{ claim: "Count 1", finding, confidence: conf, reason: "r" }], persuasive: [], weak: [], thoughts: "", ...extra });

test("a panel is varied, seeded, within bounds, and has no protected traits", () => {
  const a = M.randomPanel(12, M.seeded(7));
  const b = M.randomPanel(12, M.seeded(7));
  assert.deepEqual(a, b);
  assert.equal(a.length, 12);
  assert.equal(new Set(a.map(j => j.name)).size, 12);
  a.forEach(j => {
    assert.ok(j.age >= 18 && j.age <= 99 && j.proof >= 1 && j.proof <= 5 && Math.abs(j.institutions) <= 2 && Math.abs(j.lawsuits) <= 2);
    assert.deepEqual(Object.keys(j).sort(), ["age", "background", "id", "institutions", "lawsuits", "name", "occupation", "proof"]);
  });
  assert.deepEqual(M.normalizeJuror({ name: "", age: 7, proof: 9, institutions: "x" }, 2), { id: "j3", name: "Juror 3", age: 18, occupation: "", background: "", institutions: 0, lawsuits: 0, proof: 5 });
  assert.match(M.personaText(a[0]), /Trust in companies and institutions: .*Proof they need: /);
});

test("the brief, instructions and witnesses come from the case file", () => {
  const c = demo();
  const brief = M.brief(c);
  assert.match(brief, /^CASE: .* v\. Ulric Wolfe\. This is a civil case, not a criminal one: there is no prosecutor/);
  assert.match(brief, /CLAIMS AND THE PROOF FOR EACH ELEMENT:\nCount 1:/);
  assert.match(brief, /\[Admitted: Admitted in Defendant's Answer/);
  assert.match(brief, /EXHIBITS:\nExhibit 1:/);
  assert.doesNotMatch(M.brief(c, { admitted: ["Exhibit 2"] }), /Exhibit 1:/);
  assert.match(M.instructions(c), /preponderance of the evidence[\s\S]*Count 4 \(Defendant's claim\)/);
  const w = M.witnesses(c);
  assert.ok(w.some(p => p.name === "Ulric Wolfe" && p.side === "DEFENDANT" && p.role === "Party"));
  assert.match(M.witnessFile(c, w.find(p => p.name === "Ulric Wolfe")), /^WITNESS: Ulric Wolfe \(Party\)/);
  assert.match(M.evidenceRules(c), /Federal Rules of Evidence/);
});

test("prompts carry the persona, the closings and the other jurors in deliberation", () => {
  const c = demo();
  const j = M.randomPanel(1, M.seeded(1))[0];
  const first = M.ballotMessages(c, j, { closings: { ours: "OUR CLOSE", theirs: "THEIR CLOSE" } });
  assert.match(first[0].content, new RegExp(j.name));
  assert.match(first[1].content, /CLOSING FOR THE PLAINTIFF:\nOUR CLOSE[\s\S]*CLOSING FOR THE DEFENDANT:\nTHEIR CLOSE/);
  assert.doesNotMatch(first[1].content, /DELIBERATION/);
  const second = M.ballotMessages(c, j, { others: [{ name: "Sam", votes: [{ claim: "Count 1", finding: "not_proven", confidence: 2, reason: "No photo of the wolf" }] }] });
  assert.match(second[1].content, /DELIBERATION[\s\S]*Sam: Count 1 not proven \(2\/5\): No photo of the wolf/);
  assert.match(M.speechMessages(c, { side: "theirs" })[0].content, /counsel for the defendant \(who represents Ulric Wolfe\)/);
});

test("ballots are cleaned so every claim has a vote or none", () => {
  const c = demo();
  const b = M.normalizeBallot(c, { votes: [{ claim: "count 2: stick house", finding: "proven", confidence: 9, reason: "x" }, { claim: "Count 1", finding: "maybe" }], persuasive: ["Exhibit 2", ""], weak: "no" });
  assert.deepEqual(b.votes.map(v => [v.claim, v.finding, v.confidence]), [["Count 1", null, 0], ["Count 2", "proven", 5], ["Count 3", null, 0], ["Count 4", null, 0]]);
  assert.deepEqual(b.persuasive, ["Exhibit 2"]);
  assert.deepEqual(b.weak, []);
});

test("the tally follows the verdict rule, and the debrief finds what to strengthen", () => {
  const c = demo();
  c.counts = c.counts.slice(0, 1);
  const ballots = [
    { name: "A", first: ballot("proven"), final: ballot("proven", 5, { persuasive: ["Exhibit 2 photo"], weak: ["No witness saw him blow"] }) },
    { name: "B", first: ballot("proven"), final: ballot("not_proven", 2, { weak: ["No witness saw him blow."] }) },
    { name: "C", first: ballot("proven"), final: ballot("proven", 4, { persuasive: ["Exhibit 2 photo"] }) }
  ];
  assert.deepEqual(M.tally(c, ballots, "unanimous").map(v => [v.result, v.proven, v.notProven]), [["hung", 2, 1]]);
  const v = M.tally(c, ballots, "majority");
  assert.equal(v[0].result, "proven");
  assert.equal(M.ourWin(c, v[0]), true);
  const d = M.debrief(c, ballots, v);
  assert.deepEqual(d.weak, [{ text: "No witness saw him blow", n: 2 }]);
  assert.deepEqual(d.persuasive, [{ text: "Exhibit 2 photo", n: 2 }]);
  assert.deepEqual(d.switched.map(s => [s.name, s.to]), [["B", "not_proven"]]);
  assert.deepEqual(d.unsure.map(s => s.name), ["B"]);
  assert.equal(M.verdictLine(v), "Count 1 proven 2–1");
});

test("the trial record marks struck answers, and runs are saved newest first, 10 kept", () => {
  const c = demo();
  const t = M.newTrial(c, { mode: "trial" });
  t.transcript.push({ role: "us", speaker: "Us", text: "Q?" }, { role: "witness", speaker: "Wolfe", text: "A.", stricken: true });
  assert.equal(M.recordText(t), "Us: Q?\nWolfe: [answer struck; the jury must disregard it]");
  for (let i = 0; i < 12; i++) M.save(c, { ...M.newTrial(c), id: `r${i}` });
  M.save(c, { ...M.newTrial(c), id: "r5" });
  assert.equal(c.mockTrials.length, 10);
  assert.deepEqual(c.mockTrials.slice(0, 2).map(r => r.id), ["r5", "r11"]);
  const msgs = M.examineMessages(c, { ...t, examining: "ours", witnessSide: "ours" }, M.witnesses(c)[0], "Isn't it true?");
  assert.match(msgs[0].content, /leading question on direct, which this is/);
  assert.match(msgs[1].content, /QUESTION FROM THE PLAINTIFF: Isn't it true\?/);
});

test("full trial: the pool, strikes, examinations and directed verdicts are cleaned and applied", () => {
  const c = demo();
  const t = M.newFullTrial(c, { size: 6, rand: M.seeded(7) });
  assert.strictEqual(t.mode, "full");
  assert.strictEqual(t.full.venire.length, 6 + M.STRIKES * 2);
  assert.ok(t.full.plan.some(p => p.side === "PLAINTIFF") && t.full.plan.some(p => p.side === "DEFENDANT"), "each party is called by their own side");
  assert.ok(M.FULL_STAGES.map(s => s.id).join(",").startsWith("voir_dire,preliminary,openings,plaintiff_case,directed,defense_case,closings,charge,deliberation"));

  // Strikes: at most STRIKES each, unknown names ignored, a juror struck once, then the first `seats` left are seated
  const pool = t.full.venire;
  const { panel, struck } = M.applyStrikes(pool, {
    PLAINTIFF: [{ juror: pool[0].name, reason: "Distrusts lawsuits." }, { juror: "Nobody", reason: "x" }, { juror: pool[1].name, reason: "y" }, { juror: pool[2].name, reason: "too many" }],
    DEFENDANT: [{ juror: pool[0].name, reason: "again" }, { juror: pool[3].name, reason: "Was sued once." }, { juror: pool[4].name, reason: "third" }]
  }, 6);
  assert.deepStrictEqual(struck.map(s => s.name), [pool[0].name, pool[1].name, pool[3].name, pool[4].name]);
  assert.strictEqual(panel.length, 6);
  assert.ok(!panel.some(j => struck.some(s => s.id === j.id)));
  const strikeMsg = M.strikeMessages(c, "PLAINTIFF", pool, 6);
  assert.match(strikeMsg[0].content, /Never strike anyone for race, sex, religion or national origin/);

  // An examination: objections only from the list, sustained answers dropped, offers only of real exhibits, once each
  const ex = M.normalizeExamination({
    exchanges: [
      { question: "Where were you?", objection: "", sustained: false, ruling: "", answer: "At the straw house." },
      { question: "Isn't it true he blew it down?", objection: "leading", sustained: true, ruling: "Sustained: leading on direct.", answer: "Yes." },
      { question: "", objection: "", sustained: false, ruling: "", answer: "ignored" }
    ],
    offers: [{ exhibit: "Exhibit 1", admitted: true, ruling: "Admitted." }, { exhibit: "Exhibit 1", admitted: false, ruling: "dup" }, { exhibit: "Exhibit 99", admitted: true, ruling: "made up" }]
  }, ["Exhibit 1", "Exhibit 2"]);
  assert.strictEqual(ex.exchanges.length, 2);
  assert.strictEqual(ex.exchanges[1].objection, "Leading");
  assert.strictEqual(ex.exchanges[1].answer, "");
  assert.deepStrictEqual(ex.offers, [{ exhibit: "Exhibit 1", pages: [], admitted: true, ruling: "Admitted." }]);
  const person = M.witnesses(c)[0];
  const direct = M.examinationMessages(c, t, person, { by: "PLAINTIFF", calledBy: "PLAINTIFF", exhibits: [{ id: "Exhibit 1", description: "Photo" }] });
  assert.match(direct[0].content, /direct examination/);
  assert.match(direct[1].content, /EXHIBITS NOT YET IN EVIDENCE/);
  const cross = M.examinationMessages(c, t, person, { by: "DEFENDANT", calledBy: "PLAINTIFF", exhibits: [{ id: "Exhibit 1" }] });
  assert.match(cross[0].content, /cross-examination/);
  assert.doesNotMatch(cross[1].content, /EXHIBITS NOT YET IN EVIDENCE/);

  // Directed verdict: only the plaintiff's claims, only granted ones leave the jury, and the tally marks them
  const labels = M.claims(c).map(x => x.label);
  const pClaims = M.claims(c).filter(x => x.side === "PLAINTIFF").map(x => x.label);
  const { dismissed, rulings } = M.directedClaims(c, { rulings: [{ claim: pClaims[0], granted: true, reason: "No evidence of damages." }, { claim: "Count 99", granted: true, reason: "x" }] });
  assert.deepStrictEqual(dismissed, [pClaims[0]]);
  assert.strictEqual(rulings.length, 1);
  assert.ok(!M.claims(c, dismissed).some(x => x.label === pClaims[0]));
  assert.doesNotMatch(M.instructions(c, dismissed), new RegExp(`${pClaims[0]} \\(`));
  const ballots = [{ name: "A", final: { votes: labels.filter(l => l !== pClaims[0]).map(l => ({ claim: l, finding: "proven", confidence: 4, reason: "" })), persuasive: [], weak: [], thoughts: "" } }];
  const v = M.tally(c, ballots, "unanimous", dismissed);
  assert.deepStrictEqual(v.find(x => x.claim === pClaims[0]), { claim: pClaims[0], title: v.find(x => x.claim === pClaims[0]).title, side: "PLAINTIFF", proven: 0, notProven: 0, result: "not_proven", directed: true });
  assert.match(M.verdictLine(v), new RegExp(`${pClaims[0]} directed verdict`));
  assert.ok(M.estimateFullCalls({ jurors: 6, witnesses: 4 }) > M.estimateFullCalls({ jurors: 6, witnesses: 2 }));
});

test("objection grounds: a bare 'Objection' never becomes the ground; wording and rule numbers map to the ground", () => {
  assert.strictEqual(M.groundOf("Objection"), "");
  assert.strictEqual(M.groundOf("objection", "Sustained. That calls for hearsay under Rule 802."), "Hearsay");
  assert.strictEqual(M.groundOf("Leading question"), "Leading");
  assert.strictEqual(M.groundOf("801(c)"), "Hearsay");
  assert.strictEqual(M.groundOf("Objection: outside the scope of direct"), "Beyond the scope");
  assert.strictEqual(M.groundOf("Cumulative"), "Cumulative");
  const ex = M.normalizeExamination({ exchanges: [
    { question: "Q1?", objection: "Objection", sustained: true, ruling: "Sustained.", answer: "x" },
    { question: "Q2?", objection: "", sustained: false, ruling: "", answer: "A2" }
  ], offers: [] });
  assert.deepStrictEqual([ex.exchanges[0].objected, ex.exchanges[0].objection, ex.exchanges[0].answer], [true, "", ""]);
  assert.strictEqual(ex.exchanges[1].objected, false);
});

test("exhibits come in page by page: some pages admitted, others excluded, labels and offerable", () => {
  const t = { admitted: [], excluded: [] };
  assert.deepStrictEqual(M.parsePages("3-5, 9", 24), [3, 4, 5, 9]);
  assert.deepStrictEqual(M.parsePages([1, 2], 2), []);  // every page = the whole exhibit
  assert.strictEqual(M.recordOffer(t, { exhibit: "EX10", pages: [3, 4, 5, 9], admitted: true }, 24), "EX10, pages 3–5, 9,");
  M.recordOffer(t, { exhibit: "EX10", pages: [6], admitted: false }, 24);
  assert.strictEqual(M.admittedLabel(t), "EX10 (pages 3–5, 9)");
  assert.strictEqual(M.excludedLabel(t), "EX10 (page 6)");
  const ex = { id: "EX10", pages: Array.from({ length: 24 }, (_, i) => ({ rawText: `Text message ${i + 1}` })) };
  assert.strictEqual(M.offerable(t, ex), true);
  const b = M.brief({ timeline: [], exhibits: [ex] }, { admitted: t.admitted, admittedPages: t.admittedPages });
  assert.match(b, /EX10 \(only pages 3–5, 9 admitted; the rest is not evidence\)/);
  assert.match(b, /p9: Text message 9/);
  assert.doesNotMatch(b, /p6: /);
  M.recordOffer(t, { exhibit: "EX10", pages: [], admitted: true }, 24);
  assert.strictEqual(M.admittedLabel(t), "EX10");
  assert.strictEqual(M.offerable(t, ex), false);
});

test("an examination's offers keep their pages, and the same exhibit can be offered twice with different pages", () => {
  const r = M.normalizeExamination({ exchanges: [{ question: "Q?", objection: "", sustained: false, ruling: "", answer: "A" }], offers: [
    { exhibit: "ex10", pages: [1, 2, 3], admitted: true, ruling: "Admitted." },
    { exhibit: "EX10", pages: [7], admitted: false, ruling: "Hearsay within hearsay." },
    { exhibit: "EX10", pages: [1, 2, 3], admitted: true, ruling: "dup" },
    { exhibit: "EX99", pages: [], admitted: true, ruling: "not real" }
  ] }, ["EX10"], { EX10: 24 });
  assert.deepStrictEqual(r.offers.map(o => [o.exhibit, o.pages, o.admitted]), [["EX10", [1, 2, 3], true], ["EX10", [7], false]]);
});

test("a party with a/k/a names is one witness, not one per name", () => {
  assert.deepStrictEqual(M.parseParties("John Smith, AKA Moniker 1, Moniker 2, Moniker 3, Moniker 4"), [{ name: "John Smith", aliases: ["Moniker 1", "Moniker 2", "Moniker 3", "Moniker 4"] }]);
  assert.deepStrictEqual(M.parseParties("Acme Roofing, LLC and Bob Jones, Jr.").map(p => p.name), ["Acme Roofing, LLC", "Bob Jones, Jr."]);
  assert.deepStrictEqual(M.parseParties("Jane Doe a/k/a JD; Big Wolf, Inc. d/b/a Wolf Huffing"), [{ name: "Jane Doe", aliases: ["JD"] }, { name: "Big Wolf, Inc.", aliases: ["Wolf Huffing"] }]);
  assert.deepStrictEqual(M.parseParties("Ann Lee, Tom Lee and Sam Lee").map(p => p.name), ["Ann Lee", "Tom Lee", "Sam Lee"]);
  const c = { caseInfo: { plaintiff: "Pat Roe", defendant: "John Smith, AKA Moniker 1, Moniker 2, Moniker 3, Moniker 4" }, people: [], timeline: [] };
  const w = M.witnesses(c);
  assert.deepStrictEqual(w.map(p => p.name), ["Pat Roe", "John Smith"]);
  assert.match(M.witnessFile(c, w[1]), /Also known as Moniker 1, Moniker 2, Moniker 3, Moniker 4/);
  // Someone already in People under one of the aliases is that party, not a second witness
  const c2 = { ...c, people: [{ id: "p1", name: "Moniker 2", role: "Witness", aliases: [] }] };
  assert.deepStrictEqual(M.witnesses(c2).map(p => p.name).filter(n => /Smith|Moniker/.test(n)), ["Moniker 2"]);
});

test("thorough examinations: rounds see the testimony so far, the whole case file, and stop on done or repeats", () => {
  const c = { plaintiff: "Ann Lee", defendant: "Bob Ray", partySide: "PLAINTIFF", timeline: Array.from({ length: 90 }, (_, i) => ({ event: `Fact number ${i + 1}` })), counts: [], exhibits: [] };
  const t = M.newFullTrial(c, { size: 6 });
  assert.equal(t.full.thorough, true);
  t.transcript.push({ role: "judge", speaker: "The Court", text: "Earlier line" }, { role: "plaintiff", speaker: "Counsel", text: "Where were you on March 1?" });
  const person = { id: "p1", name: "Ann Lee", role: "Plaintiff" };
  const m = M.examinationMessages(c, t, person, { by: "PLAINTIFF", calledBy: "PLAINTIFF", thorough: true, round: 2, from: 1 });
  assert.match(m[0].content, /round 2/);
  assert.match(m[0].content, /"done" true only when nothing that matters is left/);
  assert.match(m[1].content, /THIS WITNESS'S TESTIMONY SO FAR:\nCounsel: Where were you on March 1\?/);
  assert.doesNotMatch(m[1].content, /Earlier line/);
  assert.match(m[1].content, /Fact number 90/);   // every fact, not the first 60
  const quick = M.examinationMessages(c, t, person, { by: "PLAINTIFF", calledBy: "PLAINTIFF" });
  assert.doesNotMatch(quick[1].content, /Fact number 90/);
  const redirect = M.examinationMessages(c, t, person, { by: "PLAINTIFF", calledBy: "PLAINTIFF", stage: "redirect", thorough: true });
  assert.match(redirect[0].content, /redirect examination/);
  assert.equal(M.normalizeExamination({ exchanges: [], offers: [] }).done, true);   // left out: done
  const more = M.normalizeExamination({ exchanges: [{ question: "Q1", objection: "", sustained: false, ruling: "", answer: "A" }], offers: [], done: false, remaining: ["the March 8 texts"] });
  assert.equal(more.done, false);
  assert.deepEqual(more.remaining, ["the March 8 texts"]);
  assert.equal(M.repeatsOnly(more.exchanges, ["Q2"]), false);
  assert.equal(M.repeatsOnly(more.exchanges, ["q1?"]), true);   // punctuation and case ignored
  assert.equal(M.repeatsOnly(more.exchanges, ["Q1"]), true);
  assert.ok(M.estimateFullCalls({ witnesses: 2, thorough: true }) > M.estimateFullCalls({ witnesses: 2 }));
});

test("thorough speeches cover everything instead of a short word limit", () => {
  const c = { plaintiff: "Ann Lee", defendant: "Bob Ray", partySide: "PLAINTIFF", timeline: [], counts: [], exhibits: [] };
  assert.match(M.speechMessages(c, { side: "ours", kind: "closing", thorough: true })[0].content, /2,500 words/);
  assert.match(M.speechMessages(c, { side: "ours", kind: "closing" })[0].content, /under 400 words/);
});

test("every role is told who is who: a civil case, the parties by name, and the plaintiff testifies as themselves", () => {
  const c = { caseInfo: { plaintiff: "Ann Lee", defendant: "Bob Ray, a/k/a \"Bobby\"" }, partySide: "PLAINTIFF", people: [],
    timeline: [{ event: "I paid Bob Ray $500 and he never fixed the roof" }], counts: [], exhibits: [] };
  const all = M.witnesses(c);
  const ann = all.find(w => w.name === "Ann Lee");
  const bob = all.find(w => w.name === "Bob Ray");
  assert.equal(M.partyOf(c, ann), "PLAINTIFF");
  assert.equal(M.partyOf(c, { name: "Bobby" }), "DEFENDANT");   // by a/k/a
  assert.equal(M.partyOf(c, { name: "Cal Neighbor", role: "Witness" }), "");
  const t = M.newFullTrial(c, { size: 6 });
  // The defense cross-examines the plaintiff
  const [sys, user] = M.examinationMessages(c, t, ann, { by: "DEFENDANT", calledBy: "PLAINTIFF", stage: "cross", thorough: true });
  assert.match(sys.content, /counsel for the defendant \(who represents Bob Ray\) questions Ann Lee, the plaintiff/);
  assert.match(sys.content, /there is no prosecutor/);
  assert.match(sys.content, /Ann Lee is the plaintiff in this case\. They answer only as themselves/);
  assert.match(sys.content, /what the case file says the defendant \(Bob Ray\) did was done by the defendant, not by Ann Lee/);
  assert.match(sys.content, /never as a party/);
  assert.match(user.content, /"I", "me", "my" and "we" in its facts and notes mean the plaintiff, Ann Lee/);
  assert.match(user.content, /This witness is the plaintiff\./);
  assert.doesNotMatch(user.content + sys.content, /We represent/);
  assert.match(M.examinationMessages(c, t, bob, { by: "PLAINTIFF", calledBy: "DEFENDANT", stage: "cross" })[0].content, /Bob Ray is the defendant in this case/);
});

test("each side is argued by a made-up lawyer, or our party pro se when chosen", () => {
  const cd = demo();
  const t = M.newFullTrial(cd, {});
  const us = M.ourSide(cd), them = M.otherSide(us);
  const names = M.counselNames(cd);
  assert.notStrictEqual(names.PLAINTIFF, names.DEFENDANT);
  assert.deepStrictEqual(M.counselNames(cd), names, "same names every time for a case");
  assert.strictEqual(t.full.proSe, false);
  assert.match(M.advocate(cd, t, us).label, new RegExp(`^${names[us]}, counsel for the`));
  const speech = M.speechMessages(cd, { side: "ours", kind: "opening", trial: t })[0].content;
  assert.match(speech, new RegExp(`You are ${names[us]}, counsel for the`));

  t.full.proSe = true;
  const party = M.partyName(cd, us);
  const ours = M.advocate(cd, t, us);
  assert.ok(ours.proSe);
  assert.strictEqual(ours.label, `${party} (pro se)`);
  assert.strictEqual(M.advocate(cd, t, them).name, names[them], "the other side keeps its lawyer");
  const pro = M.speechMessages(cd, { side: "ours", kind: "closing", trial: t })[0].content;
  assert.match(pro, /represents themselves \(pro se\)/);
  assert.match(pro, /first person/);
  assert.match(M.strikeMessages(cd, us, [], 6, t)[0].content, /least fair to you,/);

  // Their lawyer cross-examines our pro se party: the prompt names both
  const me = { name: party, side: us };
  const cross = M.examinationMessages(cd, t, me, { by: them, calledBy: us, stage: "cross" })[0].content;
  assert.match(cross, new RegExp(`${names[them]}, counsel for the`));
  assert.match(cross, new RegExp(`${party} represents themselves \\(pro se\\)`));
  // Our party on their own direct testifies in narrative form
  const direct = M.examinationMessages(cd, t, me, { by: us, calledBy: us, stage: "direct" })[0].content;
  assert.match(direct, /takes the stand in their own case/);
  assert.match(direct, /narrative form/);
});

test("parties: 'and' after an a/k/a starts a new party; companies with & stay whole", () => {
  const M = require("../modules/mock-trial");
  assert.deepStrictEqual(M.parseParties("John Smith a/k/a Johnny Smith and Mary Jones").map(p => p.name), ["John Smith", "Mary Jones"]);
  assert.deepStrictEqual(M.parseParties("Smith & Wesson Inc.").map(p => p.name), ["Smith & Wesson Inc."]);
  assert.deepStrictEqual(M.parseParties("Johnson and Johnson, Inc.").map(p => p.name), ["Johnson and Johnson, Inc."]);
});

test("a juror's request is shortened to fit the model, keeping the instructions and the start and end of the record", () => {
  const cd = JSON.parse(JSON.stringify(require("../modules/demo-cases").DEMO_CASES.pigs.data));
  const record = Array.from({ length: 4000 }, (_, i) => `Witness: line ${i} of the testimony about the straw house.`).join("\n");
  const j = M.randomPanel(1)[0];
  const full = M.ballotMessages(cd, j, { record });
  const fit = M.ballotMessages(cd, j, { record, budget: 30000 });
  assert.ok(full[1].content.length > 200000);
  assert.ok(fit[1].content.length + fit[0].content.length <= 30000 + 2000, fit[1].content.length);
  assert.match(fit[1].content, /JURY INSTRUCTIONS:/);
  assert.match(fit[1].content, /line 0 of the testimony/);
  assert.match(fit[1].content, /line 3999 of the testimony/);
  assert.match(fit[1].content, /left out to fit the AI model/);
  // Voting a few claims at a time
  const groups = M.claimGroups(cd, null, 2);
  assert.ok(groups.length >= 2);
  const part = M.ballotMessages(cd, j, { record, budget: 30000, only: groups[0] });
  assert.match(part[0].content, new RegExp(`Vote on these claims \\(${groups[0].join(", ")}\\)`));
});

test("ballots on groups of claims are put together into one", () => {
  const a = { votes: [{ claim: "Count 1", finding: "proven", confidence: 4, reason: "r" }, { claim: "Count 2", finding: null, confidence: 0, reason: "" }], persuasive: ["Exhibit 1"], weak: [], thoughts: "One." };
  const b = { votes: [{ claim: "Count 1", finding: null, confidence: 0, reason: "" }, { claim: "Count 2", finding: "not_proven", confidence: 3, reason: "r" }], persuasive: ["Exhibit 1", "Exhibit 2"], weak: ["damages"], thoughts: "Two." };
  const m = M.mergeBallots([a, null, b]);
  assert.deepEqual(m.votes.map(v => v.finding), ["proven", "not_proven"]);
  assert.deepEqual(m.persuasive, ["Exhibit 1", "Exhibit 2"]);
  assert.equal(m.thoughts, "One. Two.");
});

test("the jury room's lookups see the testimony and admitted exhibits only", () => {
  const cd = JSON.parse(JSON.stringify(require("../modules/demo-cases").DEMO_CASES.pigs.data));
  const ex = require("../modules/case-documents").exhibits(cd);
  ex[0].pages = [{ rawText: "Photo of the straw house, before." }, { rawText: "Photo after: only straw left." }];
  const trial = {
    admitted: [ex[0].id], admittedPages: { [ex[0].id]: [2] },
    transcript: [{ speaker: "Q", text: "Where were you?" }, { speaker: "Pig", text: "At the straw house when the wolf came." }, { speaker: "Wolf", text: "I sneezed.", stricken: true }]
  };
  const room = M.jurorTools(cd, trial);
  assert.deepEqual(room.tools.map(t => t.function.name), ["search_testimony", "read_testimony", "read_exhibit"]);
  const hit = room.run("search_testimony", { query: "wolf straw" });
  assert.match(hit.lines[0], /^2\. Pig: At the straw house/);
  assert.doesNotMatch(JSON.stringify(room.run("search_testimony", { query: "sneezed" })), /I sneezed/, "struck testimony stays struck");
  assert.equal(room.run("read_testimony", { from: 1, to: 2 }).lines.length, 2);
  const read = room.run("read_exhibit", { exhibit: ex[0].id });
  assert.match(read.text, /only straw left/);
  assert.doesNotMatch(read.text, /before/, "only the admitted page");
  if (ex[1]) assert.match(room.run("read_exhibit", { exhibit: ex[1].id }).error, /wasn't admitted/);
});

test("any trial request is fitted to the model, shortening the longest message and keeping its start and end", () => {
  const msgs = [{ role: "system", content: "You are the judge." }, { role: "user", content: `CASE FILE START ${"x".repeat(50000)} TESTIMONY END` }];
  assert.equal(M.fitMessages(msgs, 0), msgs);
  assert.equal(M.fitMessages(msgs, 100000), msgs);
  const fit = M.fitMessages(msgs, 20000);
  assert.equal(fit[0].content, "You are the judge.");
  assert.ok(fit[1].content.length + fit[0].content.length <= 20000);
  assert.match(fit[1].content, /^CASE FILE START/);
  assert.match(fit[1].content, /TESTIMONY END$/);
});

test("pages offered as '3 - 5' or backwards keep every page in the range", () => {
  assert.deepStrictEqual(M.parsePages("3 - 5, 9", 20), [3, 4, 5, 9]);
  assert.deepStrictEqual(M.parsePages("6–4", 20), [4, 5, 6]);
});

test("a small model's loose wording in ballots, objections, offers and rulings is read the way it was meant", () => {
  const c = demo();
  // "Not Proven" in capitals is a vote, not a missing one
  const b = M.normalizeBallot(c, { votes: [{ claim: "Count 1", finding: "Not Proven", confidence: 3, reason: "x" }, { claim: "Count 2", finding: "PROVEN", confidence: 4, reason: "y" }] });
  assert.deepEqual(b.votes.slice(0, 2).map(v => v.finding), ["not_proven", "proven"]);

  // "false" as a string is not sustained, and the judge's own words beat the flag
  const ex = M.normalizeExamination({ exchanges: [
    { question: "Q1?", objection: "Hearsay", sustained: "false", ruling: "", answer: "A1" },
    { question: "Q2?", objection: "Leading", sustained: true, ruling: "Overruled. You may answer.", answer: "A2" },
    { question: "Q3?", objection: "Relevance", sustained: "yes", ruling: "", answer: "A3" }
  ], offers: [{ exhibit: "Ex. 1", pages: [], admitted: "true", ruling: "Admitted." }, { exhibit: "exh #10", pages: [], admitted: "false", ruling: "Hearsay." }], done: "false" },
  ["Exhibit 10", "Exhibit 1"], { "Exhibit 1": 2, "Exhibit 10": 24 });
  assert.equal(ex.exchanges[0].answer, "A1");
  assert.equal(ex.exchanges[1].answer, "A2");
  assert.equal(ex.exchanges[2].sustained, true);
  assert.deepEqual(ex.offers.map(o => [o.exhibit, o.admitted]), [["Exhibit 1", true], ["Exhibit 10", false]]);
  assert.equal(ex.done, false);

  assert.equal(M.yes("false"), false);
  assert.equal(M.yes("No."), false);
  assert.equal(M.sustainedBy(false, "Sustained."), true);
  assert.equal(M.sustainedBy("true", "Denied."), false);

  // Directed verdict: "granted": "false" doesn't take a claim from the jury; "Count 10" isn't "Count 1"
  const p = M.claims(c).filter(x => x.side === "PLAINTIFF")[0].label;
  assert.deepEqual(M.directedClaims(c, { rulings: [{ claim: p, granted: "false", reason: "x" }] }).dismissed, []);
  assert.deepEqual(M.directedClaims(c, { rulings: [{ claim: `${p}0`, granted: true, reason: "x" }] }).dismissed, []);
  assert.deepEqual(M.directedClaims(c, { rulings: [{ claim: `${p}: whatever it's called`, granted: "Granted", reason: "x" }] }).dismissed, [p]);
});

test("jurors go element by element, count by count: an unmet element means not proven (one count needn't decide the rest)", () => {
  const c = demo();
  const labels = M.claims(c).map(x => x.label);
  assert.ok(labels.length > 1);
  const sys = M.ballotMessages(c, { id: "j1", name: "A", age: 40, job: "teacher" })[0].content;
  assert.match(sys, /Decide each claim on its own/);
  assert.match(sys, /"elements"/);
  // One count asked about: only that count is voted, whatever label the model used
  const one = M.normalizeBallot(c, { votes: [{ claim: "the first claim", finding: "proven", confidence: 4, reason: "r", elements: [{ element: "duty", met: true }] }] }, null, [labels[1]]);
  assert.deepEqual(one.votes.map(v => v.finding), labels.map((l, i) => i === 1 ? "proven" : null));
  assert.deepEqual(one.votes[1].elements, [{ element: "duty", met: true }]);
  // "Proven" with an element not met is not proven, and the reason says which
  const mixed = M.normalizeBallot(c, { votes: [
    { claim: labels[0], finding: "proven", confidence: 4, reason: "Mostly there.", elements: [{ element: "duty", met: true }, { element: "damages", met: "false" }] },
    { claim: labels[1], finding: "proven", confidence: 4, reason: "All there.", elements: [{ element: "duty", met: true }] }
  ] });
  assert.equal(mixed.votes[0].finding, "not_proven");
  assert.match(mixed.votes[0].reason, /Not met: damages/);
  assert.equal(mixed.votes[1].finding, "proven");
  assert.ok(M.SCHEMAS.ballot.json_schema.schema.properties.votes.items.required.includes("elements"));
});
