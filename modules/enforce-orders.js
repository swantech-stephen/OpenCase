// Enforce a court order (#544): when the other side ignores an order (to produce, to pay, to stop doing something),
// list what the order required and by when, log what they did or didn't do with the proof, and draft a motion to
// enforce or for contempt with a proposed order. Federal and Georgia citations; other courts get a slot to fill.
// A requirement past due and not complied with joins the deadline list. Plain language, not legal advice.
// Pure logic shared by the browser and the tests; the window is in open-enforce-orders.js.
//
//   caseData.orderEnforcement = [{ id: "O1", title, docId, enteredOn, discovery: bool,
//     requirements: [{ id: "R1", text, dueOn, status: "pending"|"complied"|"partial"|"violated",
//                      violations: [{ id: "V1", on, text, evidence: [docId] }] }],
//     conferral: { on, how, result }, motionFiledOn }]
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.EnforceOrders = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const isNode = typeof module === "object" && module.exports;
  const mod = (file, name) => {
    if (!isNode) return self[name] || null;
    try { return require(`./${file}`); } catch (e) { return null; }
  };
  const str = v => (v == null ? "" : String(v));
  const esc = s => str(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clip = (s, n) => str(s).replace(/\s+/g, " ").trim().slice(0, n);
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const date = v => (ISO.test(str(v)) ? str(v) : "");
  const STATUSES = ["pending", "complied", "partial", "violated"];
  const STATUS_LABEL = { pending: "Not due yet or not checked", complied: "Done", partial: "Partly done", violated: "Not done" };
  const MAX = { orders: 50, requirements: 40, violations: 40 };
  const slot = t => `<span style="background:#fff3a3">[${esc(t)}]</span>`;
  const para = t => `<p style="text-indent: 0.5in;">${t}</p>`;

  const CHECK = "Courts differ on what has to be shown, whether a hearing is needed, and whether you must talk to the other side first. Check your court's rules and the order itself, and talk to a lawyer or the court's self-help center if you can.";

  /** Citations by court. Only what is known with confidence; elsewhere a slot to fill. */
  const LAW = {
    US: {
      name: "federal court",
      power: "A federal court has the power to enforce its own orders, including by civil contempt. Shillitani v. United States, 384 U.S. 364, 370 (1966).",
      specificAct: "When a party fails to perform a specific act the court ordered, the court may direct the act to be done by another person at that party's expense. Fed. R. Civ. P. 70(a).",
      discovery: "When a party fails to obey an order to provide or permit discovery, the court may issue further just orders, and must order the party or its attorney to pay the reasonable expenses, including attorney's fees, caused by the failure unless it was substantially justified or other circumstances make an award unjust. Fed. R. Civ. P. 37(b)(2)(A), (C).",
      conferral: "Many districts' local rules require the parties to confer before a discovery motion, and Fed. R. Civ. P. 37(a)(1) requires a certification of a good-faith conference for a motion to compel. Check your district's local rules.",
      conferralRequired: o => Boolean(o.discovery)
    },
    GA: {
      name: "Georgia court",
      power: "Georgia courts have the power to compel obedience to their judgments and orders, and to punish disobedience as contempt. O.C.G.A. § 15-1-4(a)(3).",
      specificAct: "",
      discovery: "When a party fails to obey an order to provide or permit discovery, the court may make such orders as are just, and shall require the party or its attorney to pay the reasonable expenses, including attorney's fees, caused by the failure unless it was substantially justified or an award would be unjust. O.C.G.A. § 9-11-37(b)(2).",
      conferral: "For discovery motions, Uniform Superior Court Rule 6.4(B) (and State Court Rule 6.4(B)) requires conferring in good faith first and saying so in the motion.",
      conferralRequired: o => Boolean(o.discovery)
    }
  };
  const lawFor = caseData => LAW[str(caseData && caseData.caseInfo && caseData.caseInfo.jurisdiction)] || null;

  const nextId = (items, prefix) => `${prefix}${items.reduce((m, x) => Math.max(m, Number(str(x.id).replace(/\D/g, "")) || 0), 0) + 1}`;

  /** The orders being tracked (never creates anything) */
  const list = caseData => (Array.isArray(caseData && caseData.orderEnforcement) ? caseData.orderEnforcement : []);
  const get = (caseData, id) => list(caseData).find(o => o.id === id || str(o.title).toLowerCase() === str(id).toLowerCase()) || null;
  const ensure = caseData => { if (!Array.isArray(caseData.orderEnforcement)) caseData.orderEnforcement = []; return caseData.orderEnforcement; };
  const req = (order, id) => (order && Array.isArray(order.requirements) ? order.requirements.find(r => r.id === id) : null) || null;

  /** Documents that look like orders, to pick from */
  function suggestedOrders(caseData) {
    const docs = mod("case-documents", "CaseDocs");
    if (!docs) return [];
    const copy = JSON.parse(JSON.stringify(caseData || {}));
    return docs.all(copy).filter(d => /\b(order|judgment|decree|ruling)\b/i.test(`${d.name || ""} ${d.description || ""} ${d.userDescription || ""}`))
      .map(d => ({ id: str(d.id), name: str(d.name || d.id), description: clip(d.userDescription || d.description, 160) }));
  }

  function addOrder(caseData, { title, docId = "", enteredOn = "", discovery = false } = {}) {
    const t = clip(title, 200);
    if (!t) return { error: "Name the order (for example, Order granting motion to compel, entered March 3)." };
    const all = ensure(caseData);
    if (all.length >= MAX.orders) return { error: `At most ${MAX.orders} orders.` };
    const order = { id: nextId(all, "O"), title: t, docId: str(docId), enteredOn: date(enteredOn), discovery: Boolean(discovery), requirements: [], conferral: { on: "", how: "", result: "" }, motionFiledOn: "" };
    all.push(order);
    return { order };
  }

  function setOrder(caseData, orderId, fields = {}) {
    const o = get(caseData, orderId);
    if (!o) return { error: `No order "${orderId}".` };
    if (fields.title !== undefined && clip(fields.title, 200)) o.title = clip(fields.title, 200);
    if (fields.docId !== undefined) o.docId = str(fields.docId);
    if (fields.enteredOn !== undefined) o.enteredOn = date(fields.enteredOn);
    if (fields.discovery !== undefined) o.discovery = Boolean(fields.discovery);
    if (fields.motionFiledOn !== undefined) o.motionFiledOn = date(fields.motionFiledOn);
    if (fields.conferral && typeof fields.conferral === "object") {
      o.conferral = { on: date(fields.conferral.on), how: clip(fields.conferral.how, 300), result: clip(fields.conferral.result, 1000) };
    }
    return { order: o };
  }

  function removeOrder(caseData, orderId) {
    const all = list(caseData), o = get(caseData, orderId);
    if (!o) return { error: `No order "${orderId}".` };
    all.splice(all.indexOf(o), 1);
    return { removed: o.id };
  }

  function addRequirement(caseData, orderId, { text, dueOn = "" } = {}) {
    const o = get(caseData, orderId);
    if (!o) return { error: `No order "${orderId}".` };
    const t = clip(text, 600);
    if (!t) return { error: "Say what the order required, in its words if you can." };
    if (!Array.isArray(o.requirements)) o.requirements = [];
    if (o.requirements.length >= MAX.requirements) return { error: `At most ${MAX.requirements} requirements per order.` };
    const r = { id: nextId(o.requirements, "R"), text: t, dueOn: date(dueOn), status: "pending", violations: [] };
    o.requirements.push(r);
    return { requirement: r };
  }

  function setRequirement(caseData, orderId, reqId, fields = {}) {
    const r = req(get(caseData, orderId), reqId);
    if (!r) return { error: `No requirement "${reqId}" in order "${orderId}".` };
    if (fields.text !== undefined && clip(fields.text, 600)) r.text = clip(fields.text, 600);
    if (fields.dueOn !== undefined) r.dueOn = date(fields.dueOn);
    if (fields.status !== undefined) {
      if (!STATUSES.includes(fields.status)) return { error: `The status is one of ${STATUSES.join(", ")}.` };
      r.status = fields.status;
    }
    return { requirement: r };
  }

  function removeRequirement(caseData, orderId, reqId) {
    const o = get(caseData, orderId), r = req(o, reqId);
    if (!r) return { error: `No requirement "${reqId}".` };
    o.requirements.splice(o.requirements.indexOf(r), 1);
    return { removed: r.id };
  }

  /** Log what they did or didn't do. A logged violation marks the requirement "violated" unless it was "partial". */
  function logViolation(caseData, orderId, reqId, { on = "", text, evidence = [] } = {}) {
    const r = req(get(caseData, orderId), reqId);
    if (!r) return { error: `No requirement "${reqId}" in order "${orderId}".` };
    const t = clip(text, 1000);
    if (!t) return { error: "Say what they did or didn't do." };
    if (!Array.isArray(r.violations)) r.violations = [];
    if (r.violations.length >= MAX.violations) return { error: `At most ${MAX.violations} entries per requirement.` };
    const v = { id: nextId(r.violations, "V"), on: date(on), text: t, evidence: (Array.isArray(evidence) ? evidence : [evidence]).map(str).filter(Boolean).slice(0, 20) };
    r.violations.push(v);
    if (r.status !== "partial") r.status = "violated";
    return { violation: v, requirement: r };
  }

  function removeViolation(caseData, orderId, reqId, violationId) {
    const r = req(get(caseData, orderId), reqId);
    const i = r && Array.isArray(r.violations) ? r.violations.findIndex(v => v.id === violationId) : -1;
    if (i < 0) return { error: `No entry "${violationId}".` };
    r.violations.splice(i, 1);
    return { removed: violationId };
  }

  const today = now => { const d = new Date(now || Date.now()); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };   // the local day

  /** Where an order stands and what's missing before a motion: { breached, overdue, gaps: [text], conferralNeeded } */
  function status(caseData, orderOrId, { now } = {}) {
    const o = typeof orderOrId === "object" ? orderOrId : get(caseData, orderOrId);
    if (!o) return { error: `No order "${orderOrId}".` };
    const t = today(now);
    const reqs = Array.isArray(o.requirements) ? o.requirements : [];
    const breached = reqs.filter(r => r.status === "violated" || r.status === "partial");
    const overdue = reqs.filter(r => r.dueOn && r.dueOn < t && r.status === "pending");
    const law = lawFor(caseData);
    const conferralNeeded = Boolean(law && law.conferralRequired(o));
    const gaps = [];
    if (!reqs.length) gaps.push("List what the order required.");
    if (!o.enteredOn) gaps.push("Add the date the order was entered.");
    if (!o.docId) gaps.push("Pick the order from your documents, so it can be attached.");
    if (!breached.length) gaps.push(overdue.length ? `${overdue.length} requirement${overdue.length === 1 ? " is" : "s are"} past due: record what they did or didn't do.` : "Nothing is logged as not done yet.");
    breached.forEach(r => { if (!(r.violations || []).some(v => v.evidence && v.evidence.length)) gaps.push(`Attach proof for “${clip(r.text, 80)}” (a letter, the production log, a bank record).`); });
    if (conferralNeeded && !(o.conferral && o.conferral.on)) gaps.push("Confer with the other side first and record when and how.");
    if (!law) gaps.push("Your court's contempt and enforcement rules aren't built in: the draft leaves a slot for them.");
    return { breached: breached.map(r => r.id), overdue: overdue.map(r => r.id), gaps, conferralNeeded, ready: breached.length > 0 };
  }

  /** Compliance dates on the deadline list until each is done or a motion is filed */
  function deadlineEntries(caseData) {
    const out = [];
    list(caseData).forEach(o => (o.requirements || []).forEach(r => {
      if (!r.dueOn) return;
      out.push({
        id: `enforce-${o.id}-${r.id}`, type: "court", kind: "order-compliance",
        title: `Order compliance due: ${clip(r.text, 80)}`,
        due: r.dueOn, rule: "", servedOn: "", method: "", count: 1,
        done: r.status === "complied" || Boolean(o.motionFiledOn),
        steps: [`Required by ${o.title}${o.enteredOn ? `, entered ${o.enteredOn}` : ""}.`, "If it passes without compliance, log it under Enforce a court order."]
      });
    }));
    return out;
  }

  const docLabel = (caseData, id) => {
    if (!id) return "";
    const docs = mod("case-documents", "CaseDocs");
    const d = docs ? docs.all(JSON.parse(JSON.stringify(caseData || {}))).find(x => str(x.id) === id) : null;
    return d ? str(d.id) : id;
  };

  /**
   * The motion's body (between the caption and the signature): the order, what it required, each failure with its
   * proof, conferral, the law, and the relief. kind "enforce" or "contempt".
   */
  function motionBody(caseData, orderId, { kind = "enforce", filer = "", other = "", complyDays = 14 } = {}) {
    const o = get(caseData, orderId);
    if (!o) return "";
    const law = lawFor(caseData);
    const s = status(caseData, o);
    const who = esc(filer || "Movant"), them = esc(other || "the opposing party");
    const orderRef = `${esc(o.title)}${o.enteredOn ? `, entered ${esc(o.enteredOn)}` : ""}${o.docId ? ` (attached as ${esc(docLabel(caseData, o.docId))})` : ""}`;
    const breached = (o.requirements || []).filter(r => s.breached.includes(r.id));
    const parts = [];
    parts.push(para(`${who} asks the Court to ${kind === "contempt" ? `hold ${them} in civil contempt of, and to enforce,` : "enforce"} the ${orderRef}, because ${them} has not done what the Order required.`));
    parts.push(`<h3 style="text-align:center;">I. The Order</h3>`);
    parts.push(para(`The Order required ${them} to do the following:`));
    parts.push(`<ol>${(o.requirements || []).map(r => `<li>${esc(r.text)}${r.dueOn ? ` (by ${esc(r.dueOn)})` : ""}</li>`).join("") || `<li>${slot("what the order required")}</li>`}</ol>`);
    parts.push(`<h3 style="text-align:center;">II. What ${them} did not do</h3>`);
    if (breached.length) {
      breached.forEach(r => {
        parts.push(para(`<strong>${esc(r.text)}</strong>${r.status === "partial" ? " (only partly done)" : ""}.`));
        (r.violations || []).forEach(v => parts.push(para(`${v.on ? `On ${esc(v.on)}, ` : ""}${esc(v.text)}${v.evidence && v.evidence.length ? ` See ${v.evidence.map(e => esc(docLabel(caseData, e))).join(", ")}.` : ` ${slot("the proof of this")}`}`)));
      });
    } else parts.push(para(slot("each thing they did not do, when, and the proof")));
    if (o.conferral && o.conferral.on) {
      parts.push(`<h3 style="text-align:center;">III. Efforts to resolve this without the Court</h3>`);
      parts.push(para(`On ${esc(o.conferral.on)}, ${who} contacted ${them}${o.conferral.how ? ` by ${esc(o.conferral.how)}` : ""} to ask that ${them} comply with the Order.${o.conferral.result ? ` ${esc(o.conferral.result)}` : ""}`));
    } else if (s.conferralNeeded) {
      parts.push(`<h3 style="text-align:center;">III. Efforts to resolve this without the Court</h3>`);
      parts.push(para(slot("when and how you asked them to comply before filing, and what they said")));
    }
    parts.push(`<h3 style="text-align:center;">${s.conferralNeeded || (o.conferral && o.conferral.on) ? "IV" : "III"}. The Court's power to enforce the Order</h3>`);
    if (law) {
      parts.push(para(esc(law.power)));
      if (o.discovery) parts.push(para(esc(law.discovery)));
      else if (law.specificAct) parts.push(para(esc(law.specificAct)));
      if (kind === "contempt") parts.push(para(`${them.replace(/^the /, "The ")} knew of the Order and was able to comply, and did not. ${slot("how they knew of the Order (served, present at the hearing) and why they could have complied")}`));
    } else {
      parts.push(para(slot("your court's rule or statute on enforcing orders and contempt")));
    }
    parts.push(`<h3 style="text-align:center;">Relief requested</h3>`);
    parts.push(para(`${who} asks the Court to:`));
    const relief = [
      `Order ${them} to comply fully with the Order within ${Number(complyDays) > 0 ? Number(complyDays) : 14} days`,
      kind === "contempt" ? `Find ${them} in civil contempt and set a sanction that ends when ${them} complies` : "",
      o.discovery ? `Award ${who} the reasonable expenses caused by the failure` : `Award ${who} the costs of bringing this motion`,
      "Grant any further relief the Court finds just"
    ].filter(Boolean);
    parts.push(`<ol>${relief.map(r => `<li>${r}.</li>`).join("")}</ol>`);
    return parts.join("\n");
  }

  /** The proposed order's body */
  function proposedOrderBody(caseData, orderId, { kind = "enforce", other = "", complyDays = 14 } = {}) {
    const o = get(caseData, orderId);
    if (!o) return "";
    const them = esc(other || "the opposing party");
    return [
      para(`This matter is before the Court on the motion to ${kind === "contempt" ? "hold in contempt and to enforce" : "enforce"} the ${esc(o.title)}${o.enteredOn ? `, entered ${esc(o.enteredOn)}` : ""}. Having considered the motion${kind === "contempt" ? ", the response and the evidence" : " and any response"}, the Court finds that ${them} has not complied with the Order ${slot("the Court's findings")}.`),
      para("IT IS HEREBY ORDERED that the motion is GRANTED."),
      para(`${them.replace(/^the /, "The ")} shall comply fully with the Order within ${Number(complyDays) > 0 ? Number(complyDays) : 14} days of the date of this Order, including:`),
      `<ol>${(o.requirements || []).filter(r => r.status !== "complied").map(r => `<li>${esc(r.text)}</li>`).join("") || `<li>${slot("what must be done")}</li>`}</ol>`,
      kind === "contempt" ? para(`${them.replace(/^the /, "The ")} is found in civil contempt. ${slot("the sanction, and how it ends on compliance")}`) : "",
      para(`${them.replace(/^the /, "The ")} shall pay ${o.discovery ? "the reasonable expenses caused by the failure" : "the costs of the motion"} in the amount of ${slot("amount")}.`),
      para(`SO ORDERED this ${slot("day")} day of ${slot("month, year")}.`),
      `<p style="margin-top: 48px;">______________________________<br>Judge</p>`
    ].filter(Boolean).join("\n");
  }

  return { CHECK, STATUSES, STATUS_LABEL, LAW, list, get, suggestedOrders, addOrder, setOrder, removeOrder, addRequirement, setRequirement, removeRequirement, logViolation, removeViolation, status, deadlineEntries, motionBody, proposedOrderBody };
});
