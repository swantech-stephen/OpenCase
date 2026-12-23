---
name: supersuit
description: Work on a legal case open in SuperSuit (a litigation workspace for people representing themselves) through its MCP tools. Use when the person asks about their case, its documents, exhibits, discovery, facts, deadlines, drafts, or wants something done in SuperSuit.
---

# Working a case in SuperSuit

The `supersuit` MCP tools run inside the person's open SuperSuit tab, on the case open there. They are the same tools SuperSuit's own assistant uses, so anything you do, the person can see and do from the page.

1. **Check the link first.** Call `supersuit_status`. If it isn't connected, tell the person to open SuperSuit, open **Settings → Claude Code** in the top bar, press **Make a link token**, and tick **Connect Claude Code**.
2. **Get your bearings.** Use `get_case_overview`, then `list_documents`. Read the relevant pages (`read_document`, `outline_document`, `find_in_documents`) before you answer. Don't work from memory or guesses.
3. **Cite the record.** Every fact you state should point at its source the way SuperSuit does: `Exhibit 3, Pg 2`, `Answer, Pg 10`, `Discovery 2, Pg 1`. If the documents don't say it, say that.
4. **Changing the case.** Tools marked `[Changes the case]` only appear when the person has ticked **Let Claude Code change the case**. Each change is saved in SuperSuit's History and can be undone. Say what you changed. Suggestions the person reviews with a button stay suggestions unless they asked you to accept them.
5. **Find more tools.** If you need something you don't see, look through the tool list: there are tools for discovery responses, the case board, deadlines, depositions, the mock trial, drafting, citations and more.
6. **Not legal advice.** Describe what the documents, rules and deadlines say and what options exist. Don't tell the person what they should do as if you were their lawyer. They decide, and they can check with a licensed attorney or the court's self-help center.
