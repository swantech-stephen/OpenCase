// Function Module: collectTemplateInputs
/**
 * Asks for the extra details a document template needs (custodians, date range, service address and so on).
 * Resolves with { values, useAi }, or null if cancelled. Blank answers are fine: the document shows a [placeholder].
 */
window.collectTemplateInputs = async function collectTemplateInputs(template, { offerAi = false } = {}) {
  const form = document.createElement("div");
  form.className = "field-grid";
  (template.inputs || []).forEach(input => {
    const id = `tpl-input-${input.id}`;
    const field = document.createElement("div");
    field.className = "field" + (input.multiline ? " field-span-2" : "");
    let control;
    // A value the case already keeps for this input (input.prefill is a path into caseData, e.g. "disclosures.insurance")
    const pre = input.prefill ? String(input.prefill.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : ""), caseData) || "") : "";
    if (input.type === "select") {
      control = `<select id="${esc(id)}" class="field-input">${input.options.map(o => `<option>${esc(o)}</option>`).join("")}</select>`;
    } else if (input.type === "date") {
      const today = new Date();
      const value = input.default === "today"
        ? `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}` : "";
      control = `<input id="${esc(id)}" class="field-input" type="date" value="${value}">`;
    } else if (input.multiline) {
      control = `<textarea id="${esc(id)}" class="field-input" rows="3" placeholder="${esc(input.hint || "")}">${esc(pre)}</textarea>`;
    } else {
      control = `<input id="${esc(id)}" class="field-input" type="text" placeholder="${esc(input.hint || "")}" value="${esc(pre)}">`;
    }
    field.innerHTML = `<label class="field-label" for="${esc(id)}">${esc(input.label)}</label>${control}`;
    form.appendChild(field);
  });
  if (offerAi) {
    const ai = document.createElement("label");
    ai.className = "field-span-2";
    ai.innerHTML = `<input type="checkbox" id="tpl-input-useAi"> Draft the analysis sections with AI from the case's counts and timeline`;
    form.appendChild(ai);
  }

  const choice = await openDialog({
    title: template.title,
    message: (template.inputs || []).length ? "Fill in what you know. Anything left blank appears as a [placeholder] in the document." : "",
    content: form,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Create document", value: "create", variant: "primary" }
    ]
  });
  if (choice !== "create") return null;

  const values = {};
  (template.inputs || []).forEach(input => {
    values[input.id] = form.querySelector(`#tpl-input-${input.id}`)?.value.trim() || "";
  });
  return { values, useAi: Boolean(form.querySelector("#tpl-input-useAi")?.checked) };
}
