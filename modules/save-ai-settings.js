// Function Module: saveAiSettings
window.saveAiSettings = async function saveAiSettings(draft) {
  const keys = { ...draft.keys };
  Object.keys(draft.removeKey).forEach(p => { if (draft.removeKey[p]) keys[p] = ""; });

  let res;
  try {
    res = await fetch("/api/ai/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider: draft.provider, config: draft.config, keys })
    });
  } catch {
    throw new Error("Couldn't reach the OpenCase server to save the settings.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Couldn't save the settings (HTTP ${res.status}).`);
  window.aiSettings = data;
}
