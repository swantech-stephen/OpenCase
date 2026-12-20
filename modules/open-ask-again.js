// Function Module: Ask again when the readers disagree (#1244). After a reader saves a record where the page-text
// reader and the AI model disagree, each such field is asked about once more, alone, through the shared pool. The
// answer settles the disagreement only when the page has that value by the field's name. Logic in ask-again.js.

/** On unless turned off in AI settings; needs a connected model */
window.askAgainOn = function askAgainOn() {
  if (!window.aiAvailable || typeof aiSettings === "undefined") return false;
  const c = (aiSettings.config && aiSettings.config.lmstudio) || {};
  return c.askAgain !== "off";
};

/** The disagreements to ask about: every one, or one record's ({ kind, recordId }) */
window.askAgainItems = function askAgainItems({ kind = "", recordId = "" } = {}) {
  return ToCheck.all(caseData).filter(x => x.alt != null && !x.checked && !x.askedAgain && (!kind || x.kind === kind) && (!recordId || x.recordId === String(recordId)))
    .map(x => ({ ...x, needles: ToCheck.needles(x), altNeedles: ToCheck.needles({ ...x, quote: "", value: x.alt, shown: x.altShown }) }));
};

/** Asks about each disagreement once. Returns { asked, settled: [{ id, label, winner }] } */
window.askAgainDisagreements = async function askAgainDisagreements({ kind = "", record = null, recordId = "", outside = false, force = false } = {}) {
  if (!force && !askAgainOn()) return { asked: 0, settled: [] };
  const items = askAgainItems({ kind, recordId: recordId || (record && record.id) || "" });
  const settled = [];
  let asked = 0;
  for (const item of items) {
    const text = toCheckPage(item).text;
    const q = AskAgain.question(item, text);
    if (!q) continue;
    asked++;
    let reply = null;
    try {
      const work = () => streamFetchJSON({ model: MODEL_NAME, messages: q.messages, temperature: 0, response_format: q.schema }, `Asking again: ${item.label}`);
      const raw = await (window.agentPool ? agentPool.run(work, { label: `Ask again · ${item.label}`, group: "ask-again", outside }) : work());
      reply = typeof raw === "string" ? (window.ModelJSON ? ModelJSON.parse(raw) : JSON.parse(raw)) : raw;
    } catch { continue; }
    const winner = AskAgain.judge(item, q, reply, text);
    const r = ToCheck.settle(caseData, item.id, winner || "unsure");
    if (winner && !r.error) settled.push({ id: item.id, label: item.label, winner });
  }
  if (asked) { saveCaseState(); if (typeof renderAll === "function") renderAll(); }
  return { asked, settled };
};
