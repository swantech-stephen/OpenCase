---
description: Check the case's chronology and discovery against the filed documents, citing pages
argument-hint: "[optional: what to focus on]"
---
Check the case open in SuperSuit against what was actually filed. Focus: $ARGUMENTS

1. Call `supersuit_status`; if it isn't connected, say how to connect and stop.
2. Call `list_documents` to see what's filed, then `check_filings` to compare the case file with the filed documents. If `check_filings` isn't offered (SuperSuit allows read only), use `get_timeline` and `read_document` to compare them yourself.
3. Report each problem with the document and page it comes from (for example "Answer, Pg 4"): what the case says, what the filing says, and the fix. List what checked out in one line.

Don't change anything unless I ask. Describe what the documents say; it isn't legal advice.
