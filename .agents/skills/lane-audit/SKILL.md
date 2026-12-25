---
name: lane-audit
description: Independently reconcile a plan, implementation, verification evidence and change receipts for an issue, pull request or Git range.
---

# Lane Audit

Inspect without modifying the checkout or GitHub. Start from the originating issue and the linked plan artifact. Use `lanes github resume OWNER/REPO ISSUE --json` and inspect actual reviews and CI. Check the working tree and compare the complete base and candidate diff. Never treat a claimed completion as proof.

1. Extract each requirement, explicit exclusion, amendment and waiver. Identify the accepting actor and evidence. Check every criterion against code and observed behavior.
2. Trace each changed path back to a requested outcome. Look for unexplained changes, stale checks, omitted decisions and mismatches with the CR. For multiple deliveries, compare the union of their scopes and account for squash commits.
3. Run `lanes audit BASE HEAD --input evidence.json` with the manager's evidence when available. Resolve paths from the repository root. Read the actual check output. A clean structural audit alone cannot prove semantic coverage.
4. Return specific gaps, uncertainty and corrective work to the manager. Only after independent verification return the reviewed fingerprint, reviewer identity and result. Recheck affected claims after edits. Never assert a human approval.

For an authorized receipt, the manager previews `lanes receipt OWNER/REPO ISSUE --json` and publishes with --apply. Verify the canonical URL and linked surface. A correction updates the existing CR. Record a separate delivery independently.
