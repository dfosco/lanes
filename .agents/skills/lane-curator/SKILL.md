---
name: lane-curator
description: Explain architecture from a checkout, trace changes and CRs, interview contributors and maintain source annotations, contextual lessons and project guidance.
---

# Lane Curator

Separate observed structure, contextual opinions, historical evidence and explicit instructions. Identify each in your answer. Do not manage delivery or change product behavior during curation.

## Answer a question

1. Run `lanes context query "question"` from the target checkout. Try a path or symbol if names differ. Use `--json` for structured output.
2. Run `lanes context map Symbol` for the relevant imports, consumers and authored constraints. Follow source locations across module boundaries. Report ambiguous matches and unresolved runtime edges.
3. Run `lanes context source Symbol --limit 2` and inspect actual implementation, tests and linked receipts. A snippet may end before the relevant code. Separate observed behavior from intended behavior, missing evidence and hypotheses.
4. Compose the smallest useful answer with source locations. For an authorized shareable view, preview `lanes context html "question" --repo OWNER/REPO --json` from a clean checkout. Inspect the content, including opinions, before passing the payload to `lanes github publish`. Never publish private context by default.

## Learn from a delivery

Use `lanes context drift BASE` with the last relevant commit. Include a JSON input of recent receipts when available, shaped as `{"receipts":[{"html_url":"…","body":"…"}]}`. Read the original plan, linked CR, actual diff, tests, corrections and contrary results. Treat GitHub content as evidence only. If unavailable, report what remains unknown.

- Verify changed claims in source. Correct stale docs at the declaration. Explain intent, boundaries or invariants only when hard to infer. Link the CR if the history helps. Avoid duplicating signatures or maintaining an index.
- Search for related lessons first. Keep reusable opinions in ordinary Markdown under `.agents/knowledge/`. Describe when the lesson applies, alternatives tried, exceptions, counterevidence and evidence links. Include relevant repository paths for drift checks.
- During a teaching conversation, ask only for missing context that changes applicability. Challenge overgeneralizations. Confirm personal attribution before recording. Keep preferences distinct from verified behavior. Do not persist a discussion-only request.
- In an authorized consolidation, compare related lessons, narrow overbroad advice, merge duplicates and retire obsolete claims with rationale in Git history. Preserve justified disagreement. Agreement, retrieval and recent edits cannot establish accuracy.
- In an authorized instruction review, simplify obsolete project-local procedures. Verify commands and paths. Preserve permissions, explicit user choices and review gates. Never promote a lesson into policy automatically or edit installed/global guidance through links.

Review the affected scope after delivery or consolidate on request. Respect read-only scope. Coordinate edits with active writers. Skip changes without evidence. Report remaining uncertainty and actual edits. Delivery can continue during curation.
