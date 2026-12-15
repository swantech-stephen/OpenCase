# Writing a plugin

A plugin is a folder in `plugins/` (or the folder in `OPENCASE_PLUGINS_DIR`) named after its id, holding a `plugin.json` and the scripts and styles it lists. `plugins/example-word-count` is a working example: copy it to start.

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

Scripts run in the page after OpenCase has loaded, with the same globals as its own modules (`caseData`, `CaseDocs`, `People`, `saveCaseState()` and the rest). Add things through `OpenCasePlugins`, so OpenCase knows which plugin added them:

- `OpenCasePlugins.registerTool(def)`: an agent tool, with the same definition as `AgentTools.register` (see AGENTS.md). An edit tool calls `ctx.claimEdit()` before changing the case, so the chat's limit on changes and **Undo the agent's changes** cover it.
- `OpenCasePlugins.addJurisdiction({ id, name, base, rules })`: `base` copies a built-in jurisdiction's courts and rules, so give only what differs. Rule values you give count as unchecked unless you mark them `"checked": true` with a `source`.
- `OpenCasePlugins.addTemplate(def)`: a document template, the same shape as those in `modules/doc-templates.js` (`id`, `phase`, `title`, `format`, `inputs`, `sections` with `build(c)`).
- `OpenCasePlugins.data()`: the plugin's own object in the case (`caseData.plugins["my-plugin"]`). Keep your case data there; it stays when the plugin is turned off.

## Testing

`test/example-plugin.test.js` loads the example's scripts in Node with a stand-in `OpenCasePlugins` and checks its tool and template. Do the same for yours.
