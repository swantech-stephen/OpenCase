---
description: Show which case is open in SuperSuit and whether Claude Code may change it
---
Call `supersuit_status`. If SuperSuit isn't connected, tell me how to connect it (AI settings → Claude Code in SuperSuit) and stop.

If it is connected, call `get_case_overview` and give me a short summary: the case title, court and case number, the parties, what's in the case (documents, chronology, discovery), and whether Claude Code may change the case or only read it.
