// Need more discovery before answering summary judgment (#726). When the other side moves for summary judgment
// before discovery is done, the response can ask the court to wait or deny the motion until the facts can be found
// (Fed. R. Civ. P. 56(d); O.C.G.A. § 9-11-56(f)). Courts want specifics: each fact sought, why it would create a
// genuine dispute, the discovery that would find it, and why it isn't done yet. Links each fact to our discovery
// still waiting for an answer, warns where diligence looks thin, and drafts the declaration and the response section.
// Pure logic shared with the tests; the window is open-sj-discovery.js.
//   caseData.sjDiscovery = { motionServedOn, responseDue, cutoff, facts: [{ id, fact, matters, refs: ["kind:id"], plan, why }],
//                            filedOn, outcome }
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SjDiscovery = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const side = () => (isNode ? require("./party-side") : self.PartySide);
  const str = v => (v == null ? "" : String(v)).trim();
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const iso = v => (ISO.test(str(v)) ? str(v) : "");
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const addDays = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const isGA = law => str(law).toUpperCase() === "GA";

  const KINDS = { interrogatories: "Interrogatory", documentRequests: "Request for production", admissions: "Request for admission" };
  const OUTCOMES = { "": "Not decided yet", granted: "Granted: more time for discovery", denied: "Denied", moot: "Motion decided on the merits" };

  /** Our discovery requests, each with a ref "kind:id", a label, and whether they still owe an answer. */
  function ourRequests(caseData) {
    const P = side(), role = caseData && caseData.partyRole, out = [];
    for (const kind of Object.keys(KINDS)) {
      const items = Array.isArray(caseData && caseData[kind]) ? caseData[kind] : [];
      const ours = P ? P.filterBySide(items, "ours", role) : items;
      ours.forEach((it, i) => out.push({ ref: `${kind}:${it.id}`, kind, label: `${KINDS[kind]} ${i + 1}`, text: str(it.text).slice(0, 200), servedOn: iso(it.servedOn),
        waiting: P ? P.awaitingResponse(kind, it) : !str(it.response) }));
    }
    return out;
  }

  const cleanFact = (f, refs) => ({ id: str(f.id), fact: str(f.fact).slice(0, 1000), matters: str(f.matters).slice(0, 1000),
    refs: [...new Set((Array.isArray(f.refs) ? f.refs : []).filter(r => refs.has(r)))], plan: str(f.plan).slice(0, 1000), why: str(f.why).slice(0, 1000) });

  /** Read-only: never adds caseData.sjDiscovery just by looking. */
  function state(caseData) {
    const v = caseData && caseData.sjDiscovery && typeof caseData.sjDiscovery === "object" ? caseData.sjDiscovery : {};
    const refs = new Set(ourRequests(caseData).map(r => r.ref));
    return { motionServedOn: iso(v.motionServedOn), responseDue: iso(v.responseDue), cutoff: iso(v.cutoff),
      facts: (Array.isArray(v.facts) ? v.facts : []).filter(f => f && f.id).map(f => cleanFact(f, refs)),
      filedOn: iso(v.filedOn), outcome: OUTCOMES[v.outcome] != null ? v.outcome || "" : "" };
  }
  function set(caseData, f = {}) {
    const v = state(caseData);
    for (const k of ["motionServedOn", "responseDue", "cutoff", "filedOn"]) if (k in f) v[k] = iso(f[k]);
    if ("outcome" in f && OUTCOMES[f.outcome] != null) v.outcome = f.outcome;
    caseData.sjDiscovery = v;
    return v;
  }
  function addFact(caseData, fields = {}) {
    const v = state(caseData);
    if (!str(fields.fact)) return { error: "Say what fact you need to find." };
    const n = v.facts.reduce((m, x) => Math.max(m, Number(x.id.replace(/\D/g, "")) || 0), 0) + 1;
    const fact = cleanFact({ ...fields, id: `F${n}` }, new Set(ourRequests(caseData).map(r => r.ref)));
    v.facts.push(fact);
    caseData.sjDiscovery = v;
    return { fact };
  }
  function setFact(caseData, id, fields = {}) {
    const v = state(caseData), i = v.facts.findIndex(f => f.id === id);
    if (i < 0) return { error: `No fact ${id}.` };
    v.facts[i] = cleanFact({ ...v.facts[i], ...fields, id }, new Set(ourRequests(caseData).map(r => r.ref)));
    caseData.sjDiscovery = v;
    return { fact: v.facts[i] };
  }
  function removeFact(caseData, id) {
    const v = state(caseData);
    v.facts = v.facts.filter(f => f.id !== id);
    caseData.sjDiscovery = v;
    return v;
  }

  /** The response due date: what was entered, or in Georgia 30 days after service (Uniform Superior Court Rule 6.2). */
  function responseDue(caseData, { law = "US" } = {}) {
    const v = state(caseData);
    return v.responseDue || (isGA(law) && v.motionServedOn ? addDays(v.motionServedOn, 30) : "");
  }
  const rule = law => (isGA(law) ? "O.C.G.A. § 9-11-56(f)" : "Fed. R. Civ. P. 56(d)");

  function warnings(caseData, { law = "US", today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10) } = {}) {
    const v = state(caseData), out = [], reqs = new Map(ourRequests(caseData).map(r => [r.ref, r])), due = responseDue(caseData, { law });
    if (!v.motionServedOn) out.push("Enter when their motion was served, to see when your response is due.");
    else if (!due) out.push("Check your court's local rule for the response deadline (often 21 days in federal court) and enter it.");
    else if (due < today && !v.filedOn) out.push(`Your response was due ${due}. If you missed it, ask for more time right away (Get more time).`);
    if (!v.facts.length) out.push(`List each specific fact you need. A general statement that discovery isn't finished is not enough under ${rule(law)}.`);
    for (const f of v.facts) {
      const name = `"${f.fact.slice(0, 60)}${f.fact.length > 60 ? "…" : ""}"`;
      if (!f.matters) out.push(`${name}: say why this fact would show a genuine dispute on something their motion relies on.`);
      if (!f.refs.length && !f.plan) out.push(`${name}: name the discovery that would find it (a request you served, a deposition, a subpoena).`);
      if (!f.why) out.push(`${name}: explain why you don't have it yet. Courts deny these requests when a party could have done the discovery earlier.`);
      const answered = f.refs.map(r => reqs.get(r)).filter(r => r && !r.waiting);
      if (answered.length) out.push(`${name}: ${answered.map(r => r.label).join(", ")} ${answered.length === 1 ? "has" : "have"} been answered. If the answer is incomplete, say so and point to your motion to compel or deficiency letter.`);
    }
    if (v.cutoff && v.cutoff < today && v.facts.some(f => !f.refs.length && f.plan)) out.push(`The discovery cutoff (${v.cutoff}) has passed, and some facts rely on discovery not yet served. Ask to reopen discovery as well, and explain the delay.`);
    out.push("Respond on the merits too wherever you can; if the court denies more time, it decides the motion on what you filed.");
    out.push(isGA(law) ? "The facts must be in an affidavit, sworn before a notary." : "The facts must be in a declaration or affidavit; a declaration signed under penalty of perjury (28 U.S.C. § 1746) works without a notary.");
    out.push("This is information, not legal advice.");
    return out;
  }

  const P = t => `<p style="text-indent: 0.5in; margin: 0;">${t}</p>`;
  const how = (caseData, f) => {
    const reqs = new Map(ourRequests(caseData).map(r => [r.ref, r]));
    const parts = f.refs.map(r => reqs.get(r)).filter(Boolean).map(r => `${r.label}${r.servedOn ? ` (served ${r.servedOn}${r.waiting ? ", not yet answered" : ""})` : r.waiting ? " (not yet answered)" : ""}`);
    if (f.plan) parts.push(esc(f.plan));
    return parts.join("; ");
  };
  function declarationHtml(caseData, { law = "US", name = "[Name]" } = {}) {
    const v = state(caseData), ga = isGA(law);
    const out = [P(`I, ${esc(name)}, ${ga ? "being duly sworn, state" : "declare"} as follows in support of my request under ${rule(law)}:`)];
    out.push(P(`1. I cannot yet present facts essential to justify my opposition to the motion for summary judgment${v.motionServedOn ? ` served on ${esc(v.motionServedOn)}` : ""}, for the reasons below.`));
    v.facts.forEach((f, i) => {
      out.push(P(`${i + 2}. Fact sought: ${esc(f.fact)}`));
      out.push(P(`Why it matters: ${esc(f.matters) || "[how this fact creates a genuine dispute on a point the motion relies on]"}`));
      out.push(P(`How it will be obtained: ${how(caseData, f) || "[the discovery that will find it]"}`));
      out.push(P(`Why it has not been obtained yet: ${esc(f.why) || "[the reason, and the steps taken so far]"}`));
    });
    out.push(P(ga ? "Sworn to and subscribed before me this ___ day of ________, 20__. Notary Public: ____________" : "I declare under penalty of perjury that the foregoing is true and correct. Executed on [date]."));
    return out.join("");
  }
  function responseHtml(caseData, { law = "US", party = "Plaintiff" } = {}) {
    const v = state(caseData), ga = isGA(law);
    const out = [P(`${esc(party)} asks the Court to deny the motion for summary judgment, or to defer ruling and allow time to complete discovery, under ${rule(law)}.`)];
    out.push(P(`${ga ? "Where a party opposing the motion shows by affidavit that, for stated reasons, it cannot present facts essential to justify its opposition" : "When a nonmovant shows by affidavit or declaration that, for specified reasons, it cannot present facts essential to justify its opposition"}, the court may defer considering the motion or deny it, allow time to obtain affidavits or declarations or to take discovery, or issue any other appropriate order.`));
    out.push(P(`As set out in the attached ${ga ? "affidavit" : "declaration"}, ${esc(party)} needs ${v.facts.length || "[number]"} specific fact${v.facts.length === 1 ? "" : "s"}: ${v.facts.map((f, i) => `(${i + 1}) ${esc(f.fact)}`).join("; ") || "[the facts]"}. Each bears directly on the facts the motion claims are undisputed, and ${esc(party)} has pursued them diligently.`));
    out.push(P(`For these reasons, ${esc(party)} asks the Court to deny the motion without prejudice or defer ruling until discovery on these facts is complete, and to set a schedule for supplemental briefing.`));
    return out.join("");
  }

  function deadlineEntries(caseData, { law = "US" } = {}) {
    const raw = caseData && caseData.sjDiscovery;
    if (!raw || typeof raw !== "object") return [];
    const due = responseDue(caseData, { law });
    if (!due) return [];
    const v = state(caseData);
    return [{ id: "sj-response", type: "court", kind: "response", title: "Respond to their motion for summary judgment", due, rule: isGA(law) && !v.responseDue ? "Uniform Superior Court Rule 6.2" : "",
      steps: ["Respond on the merits where you can: answer each of their numbered facts with a record cite.", ...(v.facts.length ? [`Attach the declaration for more discovery (${rule(law)}).`] : [])], servedOn: v.motionServedOn, method: "", count: 1, done: !!v.filedOn }];
  }

  return { KINDS, OUTCOMES, ourRequests, state, set, addFact, setFact, removeFact, responseDue, rule, warnings, declarationHtml, responseHtml, deadlineEntries };
});
