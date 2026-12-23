---
description: Find the other side's responses to our discovery requests in the case's documents
argument-hint: "[optional: interrogatories, document requests or admissions]"
---
In the case open in SuperSuit, find the responses to our discovery requests that the case doesn't have yet. Which ones: $ARGUMENTS

1. Call `supersuit_status`; if it isn't connected, say how to connect and stop.
2. Call `find_responses` for the requests without a response. It leaves each one as a suggestion in SuperSuit for me to accept or dismiss. If it isn't offered (SuperSuit allows read only), use `list_documents` and `read_document` to look for them yourself and tell me what you found instead.
3. Summarize: how many were found, each with the document and page it came from, and which are still missing.
