// Function Module: the choice at the top of an empty workspace (Getting started): what is being kept here, a
// lawsuit or the records of a home, a business or a farm. It is the same setting as Case > Kind of matter
// (setMatterType, with undo), put where a new user sees it first, so SuperSuit doesn't read as only for lawsuits.

// (Written in English: the page's translator puts it in the chosen language, like the rest of the main screen.)
window.renderGettingStartedKinds = function renderGettingStartedKinds() {
  const box = document.getElementById("gettingStartedKinds");
  if (!box) return;
  const current = MatterType.of(caseData);
  const hadFocus = box.contains(document.activeElement);
  box.innerHTML = MatterType.TYPES.map(t => `
    <button type="button" class="getting-started-kind" data-kind="${esc(t.id)}" aria-pressed="${t.id === current}" onclick="setMatterType('${esc(t.id)}')">
      <strong>${esc(t.label)}</strong><span>${esc(t.detail)}</span>
    </button>`).join("");
  // Choosing one redraws the list: keep the keyboard where it was
  if (hadFocus) box.querySelector('[aria-pressed="true"]')?.focus();
};
