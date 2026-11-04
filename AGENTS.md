# OpenCase — Codebase Architecture & Contribution Guidelines

This repository uses a **Browser-Native ES Module** architecture split into clean, single-responsibility files located in `./modules/`. 

All contributors and AI agents MUST adhere to these architectural rules when extending or refactoring the codebase.

---

## Directory & Module Structure

- **main.js**: Entrypoint script loaded by index.html (type="module")
- **split_app.js**: Automated AST extraction script (DO NOT edit generated modules manually)
- **modules/globals.js**: Top-level rebindable state variables & core default initializers
- **modules/index.js**: Central import loader for all modules
- **modules/init.js**: Event listeners, DOMContentLoaded handlers & DOM setup
- **modules/<feature-name>.js**: Single-purpose function modules (e.g. render-exhibits.js, render-answer.js)

---

## MANDATORY ARCHITECTURAL RULES

### 1. Window Scope Binding for Functions
Because inline HTML event handlers (e.g., onclick="renderExhibits()", onclick="saveInlineEdit('exhibits', 0)") look for functions in the global scope, **all functions must attach to the window object**:

// CORRECT: Attach functions explicitly to window
window.renderExhibits = function renderExhibits() {
  // logic...
};

// INCORRECT: Standard isolated module functions will break inline HTML handlers
function renderExhibits() {
  // logic...
}

### 2. State Re-assignment (globals.js)
State variables (such as caseData, editingState, uploadTargetMode) are declared in globals.js and bound to window using var to allow free re-assignment:

// CORRECT: Reassigning global state
window.caseData = await loadState();

// INCORRECT: Creating local module-scoped shadowed variables
let caseData = {}; 

### 3. Modular File Creation Rules
When adding new features or expanding existing logic:

- **One Feature / Domain Per File**: Create a single kebab-case JavaScript file inside ./modules/ (e.g., ./modules/render-answer.js, ./modules/answer-ingest.js).
- **Register in modules/index.js**: Whenever a new file is added to ./modules/, add an import entry in modules/index.js so it gets auto-loaded at application startup:
  import './render-answer.js';
- **Lazy Reference Execution**: If an object in globals.js or another module references a function before it has finished loading, wrap it in an arrow function to defer evaluation:
  defaults: () => window.defaultInterrogatories()

---

## Step-by-Step: How to Add New Code

1. **New Functions**: Write the function in a dedicated file inside ./modules/<feature-name>.js and assign it to window.<functionName>.
2. **New Global State**: Add rebindable state variables to ./modules/globals.js.
3. **New Event Listeners / Initialization**: Place DOM listeners or DOMContentLoaded setups in ./modules/init.js.
4. **Register Module**: Import the new file inside ./modules/index.js.
5. **Register Render**: Add a call to the new module's render function in ./modules/render-all.js if necessary.