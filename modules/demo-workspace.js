// Function Module: startDemoWorkspace
// The no-account demo at /demo (issue #56), linked from the sales page. It opens one of the fictional demo
// cases (?case=<key>, otherwise the first) and lets the visitor use the whole workspace on it, and switch
// between the demo cases from the Demos menu. Nothing is saved or uploaded: caseStorageKey stays empty, so
// saveCaseState does nothing, storeOriginal skips the upload, and the account-only controls are hidden.
window.startDemoWorkspace = function startDemoWorkspace() {
  checkAiAvailability();

  const requested = new URLSearchParams(window.location.search).get("case");
  const keys = Object.keys(DEMO_CASES);
  const key = Object.prototype.hasOwnProperty.call(DEMO_CASES, requested) ? requested : keys[0];
  caseData = structuredClone(DEMO_CASES[key].data);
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
    text.innerHTML = "<strong>Demo workspace.</strong> Every case here is fictional. Try anything: nothing you change or upload is saved, and it all resets when you reload. Switch cases under <strong>Demos → Demo cases</strong>.";
    const actions = document.createElement("span");
    actions.className = "demo-banner-actions";
    const signUp = document.createElement("a");
    signUp.className = "btn btn-primary";
    const exit = document.createElement("a");
    exit.className = "btn";
    if (window.STATIC_DEMO) {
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
    banner.append(text, actions);
    document.querySelector(".app-bar")?.after(banner);
  }

  renderAll();
  renderSaveStatus();
}
