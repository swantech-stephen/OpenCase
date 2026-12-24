# Writing a plugin

A plugin is a folder in `plugins/` (or the folder in `OPENCASE_PLUGINS_DIR`) named after its id, holding a `plugin.json` and the scripts and styles it lists. `plugins/example-word-count` is a working example: copy it to start.

Plugins are add-ons made outside SuperSuit. Tools that ship with SuperSuit but stay hidden until a matter turns them on are **packs** (Case → More → Packs; see "Packs" in AGENTS.md), not plugins.

## plugin.json

```json
{
  "id": "my-plugin",
  "name": "My plugin",
  "version": "1.0.0",
  "author": "You",
  "description": "What it does, in a sentence.",
  "scripts": ["main.js"],
  "styles": ["main.css"],
  "adds": { "tools": ["my_tool"], "jurisdictions": [], "templates": [], "forms": [] },
  "access": ["case-read"],
  "hosts": []
}
```

- `id`: lowercase letters, numbers and dashes; the folder has the same name.
- `scripts` and `styles`: files inside the folder. Only these are served to the page.
- `adds`: what the plugin adds, shown to the user before they turn it on.
- `access`: what it can reach, shown the same way: `case-read`, `case-edit`, `ai`, `network` (list the hosts in `hosts`).

## What a script can use

Scripts run in the page after SuperSuit has loaded, with the same globals as its own modules (`caseData`, `CaseDocs`, `People`, `saveCaseState()` and the rest). Add things through `OpenCasePlugins`, so SuperSuit knows which plugin added them:

- `OpenCasePlugins.registerTool(def)`: an agent tool, with the same definition as `AgentTools.register` (see AGENTS.md). An edit tool calls `ctx.claimEdit()` before changing the case, so the chat's limit on changes and **Undo the agent's changes** cover it.
- `OpenCasePlugins.addJurisdiction({ id, name, base, rules })`: `base` copies a built-in jurisdiction's courts and rules, so give only what differs. Rule values you give count as unchecked unless you mark them `"checked": true` with a `source`.
- `OpenCasePlugins.addTemplate(def)`: a document template, the same shape as those in `modules/doc-templates.js` (`id`, `phase`, `title`, `format`, `inputs`, `sections` with `build(c)`).
- `OpenCasePlugins.addPanel({ id, title, description, open })`: a window of your own. It's listed under Case → More, below Plugins, and `open()` runs when the person clicks it (build it with `openDialog({ title, content, actions })`). List the id under `adds.panels`.
- `OpenCasePlugins.addDeadlines(fn)`: dates for the deadline list. `fn(caseData)` returns `[{ id, title, due: "YYYY-MM-DD", rule, done }]`; they're listed, sorted and exported to the calendar with the case's own deadlines.
- `OpenCasePlugins.data()`: the plugin's own object in the case (`caseData.plugins["my-plugin"]`). Keep your case data there; it stays when the plugin is turned off.

## Testing

`test/example-plugin.test.js` loads the example's scripts in Node with a stand-in `OpenCasePlugins` and checks its tool and template. Do the same for yours.

## A bigger example: the grant planner

`plugins/grant-planner` plans and itemizes a grant application (project, each grant's cap, match, indirect rate and deadline, a budget by category with quotes and justifications, checks and drafts), and reads the grant's own files: uploaded notices and quotes become suggestions to accept, read by the model in page-sized pieces when AI is on and by a plain text scan when it isn't (`grant-files.js`, `grant-files-ui.js`). It shows the pattern for a larger plugin: the logic in a file that also loads in Node (`grant-planner.js`, tested in `test/grant-planner.test.js`), and the panel, deadlines and agent tool in `grant-planner-ui.js`, all calling the same functions.

