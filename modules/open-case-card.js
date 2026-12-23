// Function Module: Case card (#1168). Sends the case's who, where and when to every phone with the Case card app (and
// to phones added later), the same way Court day sends a hearing. The phone picks it up when it next has signal.

/** Returns { phones, card } or { error } */
window.sendCaseCardToPhone = async function sendCaseCardToPhone() {
  if (window.IS_DEMO) return { error: "Phone apps connect to SuperSuit running on your own computer, so the demo has none." };
  const card = CaseCard.build(caseData);
  try {
    const r = await fetch("/api/companion/config/card", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(card) });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) return { error: out.error || `HTTP ${r.status}` };
    const apps = await (await fetch("/api/companion/apps")).json().catch(() => ({ links: [], hubs: [] }));
    const phones = (apps.links || []).filter(l => l.app === "card").length;
    return { phones, card: out.config || card };
  } catch (e) {
    return { error: `Couldn't reach SuperSuit's server: ${e.message}` };
  }
};
