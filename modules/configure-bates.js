// Function Module: openBatesSettings
window.openBatesSettings = async function openBatesSettings() {
  if (!window.BatesNumbering) return;
  const current = BatesNumbering.getBatesConfig(caseData);

  const container = document.createElement("div");
  container.className = "bates-settings-form";
  container.innerHTML = `
    <div class="field" style="margin-bottom: 12px;">
      <label class="field-label" for="bates-prefix-input">Bates Prefix</label>
      <input id="bates-prefix-input" class="field-input" type="text" value="${esc(current.prefix)}" placeholder="e.g. PLTF- or DEF-" />
      <small class="field-hint">Prefix stamped at the beginning of each Bates number.</small>
    </div>
    <div class="field" style="margin-bottom: 12px;">
      <label class="field-label" for="bates-start-input">Starting Number</label>
      <input id="bates-start-input" class="field-input" type="number" min="1" step="1" value="${current.startNumber}" />
      <small class="field-hint">The first number in the sequence (usually 1).</small>
    </div>
    <div class="field" style="margin-bottom: 12px;">
      <label class="field-label" for="bates-digits-input">Padding Digits</label>
      <input id="bates-digits-input" class="field-input" type="number" min="1" max="12" step="1" value="${current.digits}" />
      <small class="field-hint">Number of digits to pad with zeros (e.g. 6 gives 000001).</small>
    </div>
  `;

  const choice = await openDialog({
    title: "Bates Stamping Configuration",
    content: container,
    actions: [
      { label: "Cancel", value: "cancel" },
      { label: "Save & Apply", value: "save", variant: "primary" }
    ]
  });

  if (choice === "save") {
    const prefixInput = container.querySelector("#bates-prefix-input");
    const startInput = container.querySelector("#bates-start-input");
    const digitsInput = container.querySelector("#bates-digits-input");

    const prefix = prefixInput ? prefixInput.value.trim() : current.prefix;
    const startNumber = startInput ? Math.max(1, parseInt(startInput.value, 10) || 1) : current.startNumber;
    const digits = digitsInput ? Math.max(1, parseInt(digitsInput.value, 10) || 6) : current.digits;

    if (!caseData.batesConfig) caseData.batesConfig = {};
    caseData.batesConfig.prefix = prefix;
    caseData.batesConfig.startNumber = startNumber;
    caseData.batesConfig.digits = digits;

    BatesNumbering.updateCaseBates(caseData);
    saveCaseState();
    renderExhibits();
    notify(`Bates numbering updated with prefix "${prefix}".`);
  }
};
