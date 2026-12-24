// Function Module: agent skills in the chat. Agent mode shows a few skills as chips plus "All skills", which lists
// everything the agent can do (AgentSkills) with a Run button each. A skill whose prompt has a [bracketed part]
// goes into the chat box with that part selected, for the user to fill in before sending.
window.renderAgentSkillChips = function renderAgentSkillChips() {
  const box = document.getElementById("agentSkillChips");
  if (!box || box.dataset.ready) return;
  box.dataset.ready = "1";
  // Both sets are drawn; the kind of matter shows one (a lawsuit's, or a records matter's)
  const chip = (s, attr) => `<button type="button" ${attr} class="chat-chip" data-skill="${esc(s.id)}" title="${esc(s.description)}">${esc(s.label)}</button>`;
  box.innerHTML = AgentSkills.chips().map(s => chip(s, 'data-court-chip')).join("") + AgentSkills.chips({ records: true }).map(s => chip(s, "data-records-only")).join("") + `<button type="button" class="chat-chip chat-chip-skills" onclick="openAgentSkills()" title="Everything the agent can do">All skills…</button>`;
  box.addEventListener("click", ev => {
    const btn = ev.target.closest("[data-skill]");
    if (btn) runAgentSkill(btn.dataset.skill);
  });
};

window.runAgentSkill = function runAgentSkill(id) {
  const skill = AgentSkills.byId(id);
  if (!skill) return;
  if (ChatAgent.normalizeMode(chatWidgetState.mode) !== "agent") setChatMode("agent");
  const blank = AgentSkills.blank(skill.prompt);
  if (!blank) {
    sendQuickChatMessage(skill.prompt);
    return;
  }
  const input = document.getElementById("chatInput");
  if (!input) return;
  input.value = skill.prompt;
  input.focus();
  input.setSelectionRange(blank.start, blank.end);
  notify("Fill in the highlighted part, then send.", "info");
};

// A skill whose tools are all in packs that are off for this matter isn't listed (Case → More → Packs)
window.skillShowing = function skillShowing(skill) {
  const off = window.Packs ? Packs.offTools(window.caseData) : new Set();
  const tools = skill.tools || [];
  return !off.size || !tools.length || tools.some(t => !off.has(t));
};

window.openAgentSkills = async function openAgentSkills() {
  const form = document.createElement("div");
  form.className = "agent-skills";
  form.innerHTML = `
    <p class="field-hint">The agent works on the case for you, one step at a time in the chat, and anything it changes can be undone. Run a skill as is, or pick one marked <em>fill in</em> to add a detail first. You can also just ask in your own words.</p>
    ${AgentSkills.groups().map(g => ({ ...g, skills: g.skills.filter(skillShowing) })).filter(g => g.skills.length).map(g => `
      <section class="agent-skills-group">
        <h3>${esc(g.name)}</h3>
        ${g.skills.map(s => `
          <div class="agent-skill">
            <div class="agent-skill-text"><strong>${esc(s.label)}</strong><span>${esc(s.description)}</span></div>
            <button type="button" class="btn btn-action" data-run="${esc(s.id)}">${AgentSkills.blank(s.prompt) ? "Fill in" : "Run"}</button>
          </div>`).join("")}
      </section>`).join("")}`;
  form.addEventListener("click", ev => {
    const btn = ev.target.closest("[data-run]");
    if (btn) btn.closest("dialog").close(`skill:${btn.dataset.run}`);
  });
  const choice = await openDialog({ title: "What the agent can do", content: form, actions: [{ label: "Close", value: "cancel" }] });
  if (choice && choice.startsWith("skill:")) {
    if (typeof openChatWidget === "function" && !chatWidgetState.open) openChatWidget();
    runAgentSkill(choice.slice(6));
  }
};
