---
name: lanes-stack
description: Plan, document and implement in parallel in a single agent session on one PR stack. Queue every user input and record requests in GitHub issues at the first safe implementation break.
---

# Lanes Stack

Use [Lane Manager](../lane-manager/SKILL.md) for intent, planning, GitHub records, preview and acceptance. Replace its delegation, dispatch and worker lifecycle rules with the loop below. Do not spawn or delegate to workers. Own discovery, implementation, integration and checks directly.

## Establish scope

- Start the input queue with the initial request. Recover existing intent, plan, amendments, open requests, receipts and checks. Use `lanes github resume OWNER/REPO ISSUE` when applicable. Verify the repository, working tree, branch, PR bases and heads, and actual issue hierarchy. Reconcile pending work before resuming.
- Keep the manager's plan-only boundary. For planning or validation, present the breakdown and queued issue drafts, then stop before implementation. Resolve unclear scope or authority before affected work. Follow repository instructions and user limits for every write.
- Identify the next independently verifiable slice, its paths, prerequisites, issue and acceptance check. Plan enough to start safely. Keep later tasks visible and refine them as evidence arrives.

## Work in one stack

1. Keep planning, documentation and implementation moving in parallel by interleaving them. Implement the ready slice while refining later work and updating records during test runs, build waits and other breaks. Run independent checks concurrently where possible. Serialize overlapping writes.
2. Keep one ordered chain of reviewable changes. Reuse the current branch and existing stack. The first PR targets the agreed base and each subsequent PR targets its predecessor's branch. Extend the appropriate layer for new work. Create branches, push and open PRs only when authorized. Otherwise keep a local outline of the layers and pending publication. Preserve unrelated changes.
3. Check each layer against its base and verify the combined result at the tip. After changing a lower layer, recheck dependent diffs, bases and tests. Update the existing plan with observed evidence and remaining work before advancing.

## Handle input continuously

- Queue every user input immediately in arrival order, including follow-ups during checks or publication. Preserve its meaning, affected issue or layer, and status. Answer questions promptly. Honor stops, cancellations and restrictions immediately. Pause conflicting work and replan as needed.
- At the first safe implementation break, before starting another slice, document each new request in the relevant GitHub issue. If already between operations, do this now. Reuse existing issues, preserve authored intent and history, and link material amendments and superseded requests. Keep task breakdowns in the plan. Track informational input without turning it into work.
- Check current issue content before writing. Respect approval requirements and exclude sensitive details. Read back the result and retain its URL before marking a request recorded. If blocked, retain the exact proposed update, target and reason in the pending queue. Check for an existing write before retrying. Continue unaffected work.
- Reconcile the queue again before handoff or completion. Report pending drafts, blockers and next checks alongside the stack order, candidate revisions, dirty paths, integrated evidence and CR links. Keep implementation status separate from issue publication. Identify required independent review as pending until an independent reviewer verifies the candidate.
