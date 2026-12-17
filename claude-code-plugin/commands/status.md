---
description: Show which case is open in OpenCase and whether Claude Code may change it
---
Call `opencase_status`. If OpenCase isn't connected, tell me how to connect it (AI settings → Claude Code in OpenCase) and stop.

If it is connected, call `get_case_overview` and give me a short summary: the case title, court and case number, the parties, what's in the case (documents, chronology, discovery), and whether Claude Code may change the case or only read it.
