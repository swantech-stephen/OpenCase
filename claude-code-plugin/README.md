# SuperSuit for Claude Code

Work on the case open in [SuperSuit](../README.md) from [Claude Code](https://claude.com/claude-code). Claude Code gets the same tools as SuperSuit's own assistant, and uses them on the case open in your browser: it reads the documents, finds discovery responses, checks facts against the filings, drafts, and more.

## Set up

1. Start SuperSuit and sign in.
2. Add the plugin in Claude Code:

   ```
   /plugin marketplace add swantech-stephen/SuperSuit
   /plugin install supersuit@supersuit
   ```

3. In SuperSuit, open **Settings → Claude Code** in the top bar:
   - press **Make a link token** (on the same computer it's saved to `~/.supersuit/claude-code.json`, where the plugin finds it);
   - tick **Connect Claude Code**;
   - tick **Let Claude Code change the case** if you want it to make changes, not just read.
4. Restart Claude Code (or run `/mcp`) and ask about your case.

If SuperSuit runs on another computer, or on a port other than 13641, set `SUPERSUIT_URL` and `SUPERSUIT_TOKEN` before starting Claude Code.

## Other MCP hosts

The script works with any MCP host. With changes allowed SuperSuit offers several hundred tools, which is more than a host that loads every tool into the conversation can hold. Claude Code loads tools as it needs them, so it gets them all. Other hosts get SuperSuit's main tools plus `find_tools` (describe what you want to do) and `call_tool` (run what it found). Set `SUPERSUIT_TOOLS=all` or `SUPERSUIT_TOOLS=short` to choose yourself.

## Commands

- `/supersuit:status`: which case is open and whether Claude Code may change it
- `/supersuit:check-facts [focus]`: check the chronology and discovery against the filed documents, with pages
- `/supersuit:find-responses [which]`: find the other side's responses to our requests (left as suggestions in SuperSuit)
- `/supersuit:next-steps`: what to do next, most pressing first

Type `@` in Claude Code to attach a case document (or one page of it) by name; it is read from the open case.

You can also just ask in your own words; the plugin's skill tells Claude Code how to work a case.

## How it works

```
Claude Code ──MCP (stdio)──▶ supersuit-mcp.js ──HTTP + link token──▶ SuperSuit server ◀──long poll── your SuperSuit tab
```

- The tab runs every call with SuperSuit's own tool functions, so the case is never changed behind its back.
- Each change Claude Code makes is its own History entry: **Undo** takes it back.
- With the link off, or the tab closed, Claude Code can't reach the case.
- The token is a random string; the server stores only its hash. Making a new one stops the old one.

`supersuit-mcp.js` has no dependencies; it needs Node 18 or newer.
