// The AI usage meter's browser part (issue #366): every AI call is counted here (streamFetchJSON, cloudChat, the
// chat) and kept on this computer. Prices and a monthly cap are set in AI settings → Usage and cost.
const AI_USAGE_KEY = "opencase-ai-usage";
const AI_PRICES_KEY = "opencase-ai-prices";
const AI_CAP_KEY = "opencase-ai-cap";
let aiCapAsk = null;        // the open "over your cap" question, shared by calls made at the same time
let aiCapAllowedFor = "";   // the month the person said to keep going in

const aiUsageRead = (key, fallback) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const aiUsageWrite = (key, value) => { try { localStorage.setItem(key, value); } catch { /* full or blocked */ } };

window.aiUsageState = function aiUsageState() {
  try { return JSON.parse(aiUsageRead(AI_USAGE_KEY, "null")) || { months: {} }; } catch { return { months: {} }; }
};
window.aiUsagePricesText = () => aiUsageRead(AI_PRICES_KEY, "");
window.aiUsagePrices = () => AiUsage.parsePrices(aiUsagePricesText());
window.aiUsageCap = () => Number(aiUsageRead(AI_CAP_KEY, "")) || 0;
window.setAiUsageSettings = function setAiUsageSettings({ prices, cap }) {
  if (prices != null) aiUsageWrite(AI_PRICES_KEY, String(prices));
  if (cap != null) aiUsageWrite(AI_CAP_KEY, Number(cap) > 0 ? String(Number(cap)) : "");
};
window.resetAiUsage = function resetAiUsage() {
  try { localStorage.removeItem(AI_USAGE_KEY); } catch { /* nothing kept */ }
};

/**
 * Counts one call. `usage` is the provider's own count ({ in, out }); without it the tokens are estimated from the
 * text sent and received.
 */
window.recordAiUsage = function recordAiUsage({ title, provider = aiSettings.provider, model, messages, reply, usage, ms } = {}) {
  try {
    const known = usage && (usage.in || usage.out);
    const state = AiUsage.record(aiUsageState(), {
      feature: title, provider, model: model || (typeof activeAiModel === "function" ? activeAiModel() : ""),
      inTok: known ? usage.in : AiUsage.tokensOf(messages),
      outTok: known ? usage.out : AiUsage.estimateTokens(reply),
      ms, estimated: !known, caseKey: typeof caseStorageKey === "string" ? caseStorageKey : ""
    });
    aiUsageWrite(AI_USAGE_KEY, JSON.stringify(state));
  } catch { /* the meter never breaks a call */ }
};

/**
 * Before a call: when this month's cost has reached the cap, asks once whether to keep going this month.
 * Calls made at the same time share the one question. Throws when the person says stop.
 */
window.aiUsageCheckCap = async function aiUsageCheckCap() {
  const month = AiUsage.monthOf();
  if (aiCapAllowedFor === month) return;
  const cap = aiUsageCap();
  if (!AiUsage.overCap(aiUsageState(), aiUsagePrices(), cap, month)) return;
  if (!aiCapAsk) {
    const spent = AiUsage.summary(aiUsageState(), aiUsagePrices(), { month }).cost;
    aiCapAsk = confirmDialog({
      title: tr("AI spending cap reached"),
      message: tr(`This month's AI use is about ${AiUsage.money(spent)}, over your cap of ${AiUsage.money(cap)}. Keep going for the rest of this month? You can change the cap in AI settings.`),
      confirmLabel: tr("Keep going")
    }).then(ok => { if (ok) aiCapAllowedFor = month; return ok; }).finally(() => { aiCapAsk = null; });
  }
  if (!(await aiCapAsk)) {
    const e = new Error(tr("Stopped: this month's AI spending cap is reached. Raise it in AI settings to continue."));
    e.capReached = true;
    throw e;
  }
};

/** " Estimated cost: $1.20." for `calls` more calls of a feature, or "" when the price isn't known */
window.aiUsageEstimateText = function aiUsageEstimateText(feature, calls) {
  const e = AiUsage.estimate(aiUsageState(), aiUsagePrices(), { feature, calls, provider: aiSettings.provider, model: activeAiModel() });
  if (e.cost == null) return "";
  return e.cost === 0 ? ` ${tr("No charge on a local model.")}` : ` ${tr(`Estimated cost: ${AiUsage.money(e.cost)}.`)}`;
};

/** The Usage and cost section of AI settings */
window.aiUsageHtml = function aiUsageHtml() {
  const prices = aiUsagePrices();
  const t = AiUsage.summary(aiUsageState(), prices);
  const n = x => Number(x || 0).toLocaleString(uiLocale());
  const rows = t.rows.map(r => `<tr><td>${esc(r.feature)}</td><td>${esc(r.model || r.provider)}</td><td>${n(r.calls)}</td><td>${n(r.inTok)} / ${n(r.outTok)}</td><td>${r.cost == null ? `<span class="muted">${esc(tr("no price"))}</span>` : esc(AiUsage.money(r.cost))}</td></tr>`).join("");
  return `
    <p class="ai-usage-total"><strong>${esc(tr(`This month: ${n(t.calls)} AI calls, ${n(t.inTok + t.outTok)} tokens`))}${t.cost || !t.unpriced ? `, ${esc(AiUsage.money(t.cost))}` : ""}</strong>${t.unpriced ? ` <span class="muted">${esc(tr(`(${n(t.unpriced)} calls have no price yet)`))}</span>` : ""}</p>
    ${rows ? `<div class="ai-usage-table-wrap"><table class="ai-usage-table"><thead><tr><th>${esc(tr("Feature"))}</th><th>${esc(tr("Model"))}</th><th>${esc(tr("Calls"))}</th><th>${esc(tr("Tokens in / out"))}</th><th>${esc(tr("Cost"))}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="panel-hint">${esc(tr("No AI calls yet this month."))}</p>`}
    ${t.estimated ? `<p class="panel-hint">${esc(tr("Calls to LM Studio are estimated from the length of the text; cloud providers report their own counts."))}</p>` : ""}`;
};
