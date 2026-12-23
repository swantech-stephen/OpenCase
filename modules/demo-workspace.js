// Function Module: startDemoWorkspace
// The no-account demo at /demo (issue #56), linked from the sales page. It opens one of the fictional demo
// cases (?case=<key>, otherwise the first) and lets the visitor use the whole workspace on it, and switch
// between the demo cases from the Demos menu. Nothing is saved or uploaded: caseStorageKey stays empty, so
// saveCaseState does nothing, storeOriginal skips the upload, and the account-only controls are hidden.
window.startDemoWorkspace = function startDemoWorkspace() {
  checkAiAvailability();

  const requested = new URLSearchParams(window.location.search).get("case");
  const keys = Object.keys(DEMO_CASES);
  const key = Object.prototype.hasOwnProperty.call(DEMO_CASES, requested) ? requested : DemoCases.FEATURED || keys[0];
  caseData = freshDemoCase(DEMO_CASES[key].data);
  editingState = null;
  normalizeCaseData();
  caseStateLoaded = true;

  document.body.classList.add("is-demo");
  if (!document.getElementById("demoBanner")) {
    const banner = document.createElement("div");
    banner.id = "demoBanner";
    banner.className = "demo-banner";
    banner.setAttribute("role", "note");
    const text = document.createElement("span");
    text.className = "demo-banner-text";
    text.innerHTML = "<strong>Demo workspace:</strong> <span class=\"demo-banner-more\">every case here is fictional. Try anything; </span>nothing you change or upload is saved<span class=\"demo-banner-more\">, and it all resets when you reload</span>.";
    // The demo cases, one click apart: each shows a different side, court and kind of filer
    const pick = document.createElement("label");
    pick.className = "demo-banner-pick";
    pick.append("Case ");
    const select = document.createElement("select");
    select.id = "demoCasePick";
    for (const entry of DemoCases.list()) {
      const option = document.createElement("option");
      option.value = entry.key;
      option.textContent = entry.label;
      select.append(option);
    }
    select.value = key;
    select.addEventListener("change", () => switchDemoCase(select.value));
    pick.append(select);
    const actions = document.createElement("span");
    actions.className = "demo-banner-actions";
    // A first-time visitor lands on a full workspace: the tour is one click away, where they are already looking
    const tour = document.createElement("button");
    tour.type = "button";
    tour.className = "btn demo-banner-tour";
    tour.textContent = "Take the tour";
    tour.addEventListener("click", () => startGuidedTour());
    actions.append(tour);
    // The demo has no AI model: a recorded run shows the agent working, with the real tools, on this case
    const watch = document.createElement("button");
    watch.type = "button";
    watch.className = "btn demo-banner-agent";
    watch.id = "demoAgentRunBtn";
    watch.textContent = "Watch the agent work";
    watch.title = "Plays a recorded run: the agent reads the deadlines and the case board, fixes what it can, and says what is left";
    watch.hidden = !demoAgentRunFor(key);
    watch.addEventListener("click", () => playDemoAgentRun());
    actions.append(watch);
    const signUp = document.createElement("a");
    signUp.className = "btn btn-primary";
    const exit = document.createElement("a");
    exit.className = "btn";
    if (window.STATIC_DEMO) {
      installDemoNoServer();
      // GitHub Pages: there is no server to sign up on, so point at the project to run your own copy
      signUp.href = "https://github.com/swantech-stephen/SuperSuit#readme";
      signUp.textContent = "Get SuperSuit (free)";
      signUp.target = "_blank";
      signUp.rel = "noopener";
      actions.append(signUp);
    } else {
      signUp.href = "/login.html#register";
      signUp.textContent = "Create an account";
      exit.href = "/";
      exit.textContent = "Exit demo";
      actions.append(signUp, exit);
    }
    banner.append(text, pick, actions);
    document.querySelector(".app-bar")?.after(banner);
  }

  renderAll();
  renderSaveStatus();
}

/** Opens another demo case from the banner's list, and puts it in the address so a reload or a shared link keeps it */
window.switchDemoCase = async function switchDemoCase(key) {
  if (!Object.prototype.hasOwnProperty.call(DEMO_CASES, key)) return;
  await loadSampleMatter(key);
  const url = new URL(window.location.href);
  url.searchParams.set("case", key);
  history.replaceState(null, "", url);
};
