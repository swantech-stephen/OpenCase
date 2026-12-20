# SuperSuit MCP Server (`mcp/`)

> **Using Claude Code?** Use the SuperSuit plugin in [`claude-code-plugin/`](../claude-code-plugin/README.md) instead. It works through the open SuperSuit tab with all of SuperSuit's tools, and every change goes into History. This older server writes to the database directly, so the open tab can overwrite its changes.

The **SuperSuit Model Context Protocol (MCP) Server** exposes SuperSuit’s legal workspace state and drafting capabilities to external AI hosts (such as Claude Desktop, Cursor, Windsurf, or custom agent workflows) over `stdio`.

It acts as a headless bridge between an AI agent and SuperSuit’s local SQLite persistence layer (`./data/users.db`) and original file store (`./data/originals/`), allowing external LLMs to inspect case facts, review OCR'd exhibit text, update pleadings, append timeline events, and generate discovery items without requiring browser automation.

---

## Architecture & Data Flow

SuperSuit uses a split storage model:
1. **Browser State (`IndexedDB`):** The web UI stores active working state in browser IndexedDB (`opencase:case:<userId>`, with each page image under its own `opencase:case:<userId>:opencase-image:<id>` key) and tracks drift against the server with a content fingerprint (`cloudSyncHash`, see `modules/fingerprint-case.js`).
2. **Server Persistence (`SQLite`):** Cloud saves are stored per user in `./data/users.db` (`cases` table: `user_id`, `case_data`, `is_compressed`, `updated_at`), while raw uploaded files live on disk in `./data/originals/<user_id>/`.

Because an MCP server runs as a local Node.js subprocess outside the browser, **`mcp/server.js` reads and writes directly to `./data/users.db`**.

```text
[AI Host: Claude Desktop / Cursor / Agent]
       │
       ▼  (MCP JSON-RPC 2.0 over stdio)
[mcp/server.js]
       │
       ├──► Reads/Writes: ./data/users.db (cases & users tables)
       └──► Reads Metadata: ./data/originals/<user_id>/*.json
```

---

## Setup & Installation

### 1. Install Dependencies
From the repository root, install the MCP SDK and schema validator:

```bash
npm install @modelcontextprotocol/sdk zod
```

### 2. Configure Your AI Host

#### Claude Desktop
Add the server to `claude_desktop_config.json`:
- **macOS:** `~/Library/Application Support/Claude/claude_desktop_config.json`
- **Windows:** `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "opencase": {
      "command": "node",
      "args": ["/absolute/path/to/opencase/mcp/server.js"],
      "env": {
        "OPENCASE_USER_EMAIL": "your-email@example.com"
      }
    }
  }
}
```

#### Cursor / Workspace MCP (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "opencase": {
      "command": "node",
      "args": ["./mcp/server.js"],
      "env": {
        "OPENCASE_USER_EMAIL": "your-email@example.com"
      }
    }
  }
}
```

### Environment Variables

| Variable | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `OPENCASE_USER_EMAIL` | Recommended | First approved user | Email of the SuperSuit account to bind to. |
| `OPENCASE_USER_ID` | Optional | — | Numeric `users.id` override (takes precedence over email). |
| `OPENCASE_DB_PATH` | Optional | `../data/users.db` | Custom path to the SQLite database file. |

---

## Expected Agent & Server Behavior

Contributors modifying `mcp/server.js` and agents interacting with its tools must adhere to the following behavioral contracts:

### 1. Context Window Protection (No Base64 Bloat)
SuperSuit embeds page-level `imageBase64` strings inside `caseData.exhibits` and `caseData.answer` for browser rendering and local vision inference.
- **Rule:** Read resources and tools (`case://current`, `case://exhibits`, `get_case_summary`) **must always strip `imageBase64` payloads** before returning JSON to the host model, preserving only `id`, `sourceFile`, `description`, `userDescription`, `relevance`, and extracted `rawText`.
- Never dump raw base64 strings into standard tool responses.

### 2. State Integrity & Non-Destructive Mutations
- **Read-Modify-Write:** Every mutating tool (`update_case_info`, `save_claim_and_relief`, `add_timeline_event`, `add_discovery_item`, `save_pleading_draft`) must load the latest `case_data` row from SQLite, parse it (decompressing gzip/deflate if `is_compressed === 1`), apply surgical updates to the target fields, and write back valid JSON.
- **Uncompressed Writes:** When saving back to SQLite, `mcp/server.js` writes uncompressed JSON (`is_compressed = 0`) and updates `updated_at = CURRENT_TIMESTAMP` so the SuperSuit web client can cleanly parse it on reload.
- **No Destructive Resets:** The MCP server intentionally does **not** expose case deletion or full-wipe tools.

### 3. Browser ↔ MCP Synchronization
Because the web frontend caches active state in browser `IndexedDB`:
- **Before using MCP:** The user must save their case to the cloud in the SuperSuit web UI at least once so a row exists in `cases`.
- **After MCP writes:** When an agent modifies the case via MCP tools, the user should **reload/refresh the SuperSuit browser tab** (or pull from cloud) so IndexedDB syncs with the updated SQLite state rather than overwriting it with stale local data.

### 4. Legal Drafting & Schema Conventions
Agents using SuperSuit tools should respect the application's data structures:
- **Party Roles:** `partyRole` must be `'PLAINTIFF'` or `'DEFENDANT'`[cite: 1].
- **Court Types:** `courtType` aligns with Georgia trial court venues (`'Magistrate Court'`, `'State Court'`, `'Superior Court'`).
- **Timeline Statuses:** Fact entries in `caseData.timeline` use `'Pending'`, `'Admitted'`, `'Denied'`, or `'Objection'`.
- **Discovery Items:** Items in `interrogatories` and `documentRequests` follow `{ id, text, response }`[cite: 1, 2].
- **Drafts:** Pleadings saved to `caseData.drafts` should be complete, court-ready text/HTML rather than placeholders[cite: 1].

---

## Exposed MCP Primitives

### Resources (Read-Only)

| URI | Description |
| :--- | :--- |
| `case://current` | Full sanitized `caseData` JSON (parties, court info, timeline, claim, relief, discovery, drafts, and exhibit text). |
| `case://exhibits` | Sanitized array of indexed exhibits with OCR text, descriptions, and page counts. |

### Tools

| Tool Name | Mode | Description |
| :--- | :--- | :--- |
| `get_case_summary` | Read | Returns the complete sanitized case object for the active user. |
| `list_original_files` | Read | Lists metadata (`id`, `name`, `type`, `size`, `sha256`, `uploadedAt`) for raw files stored in `./data/originals/<user_id>/`. |
| `update_case_info` | Write | Updates `partyRole`, `plaintiff`, `defendant`, `county`, `caseNumber`, `judge`, and `courtType`. |
| `save_claim_and_relief` | Write | Updates `claimSummary` (Statement of Claim / Defense Summary) and/or `relief` (Prayer for Relief). |
| `add_timeline_event` | Write | Appends a `{ date, event, exhibit, status }` entry to `caseData.timeline`. |
| `add_discovery_item` | Write | Appends a new question/request to `caseData.interrogatories` or `caseData.documentRequests`[cite: 1]. |
| `save_pleading_draft` | Write | Appends a titled legal pleading/motion into `caseData.drafts`[cite: 1]. |

---

## Extending the MCP Server

When adding new tools or resources to `mcp/server.js`:
1. **Validate inputs with `zod`** on every `server.tool(...)` definition so external agents receive clear schema errors.
2. **Always run `sanitizeCaseForAI()`** on any read path that returns `caseData` or `exhibits`.
3. **Never log to `stdout`:** MCP `stdio` transport uses `stdout` exclusively for JSON-RPC frames. Use `console.error(...)` for any debug logging so you do not corrupt the protocol stream.
4. **Scope strictly to the resolved user:** Always filter SQLite queries and filesystem reads by `user.id`—never expose cross-user rows or raw paths outside `./data/originals/<user_id>/`.