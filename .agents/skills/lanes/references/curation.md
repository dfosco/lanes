# Architecture, historical learning, and epistemic contract

Architecture is factual and discovered structurally. Knowledge is contextual
opinion and recalled by relevance. History records what happened. Instructions
constrain behavior. Never collapse these layers.

Before material planning, intake, implementation, or review, discover the relevant
components with `lanes architecture discover <component or path>` and recall
opinions with `lanes knowledge recall "<problem, intent, conditions>"`. Inspect
the source and complete context, not just the opinion or freshness score. Recall
is context-weighted lexical matching in this release; vary search terms.
Freshness measures elapsed time and committed code turnover, not truth.
Confidence measures evidence; applicability requires independent judgment.
All roles may disagree with any nugget, including a fresh one. Current user
intent, verified facts and applicable instructions take precedence. Record material
support, challenge, qualification, inapplicability or revalidation evidence via
`lanes knowledge react <id> --file reaction.json` (expected_revision, reaction,
actor, context, rationale, evidence). A reaction never resets the baseline.

## Intent before execution

Use Lane description/product_goals for strategic intent; Goal description for
desired outcome and why; scope for constraints; behavior for observable scenarios;
acceptance criteria for checks; plan for implementation choices. For material
observable behavior changes, use the existing behavior field by default. Write
short Given/When/Then scenarios for normal, failure and boundary behavior, with
no required Gherkin parser or test framework. Do not force scenarios on small
nonbehavioral changes. Preserve original request revisions, deviations, failed
approaches, corrections, outcomes and actual acceptance evidence. Do not rewrite
historical intent after execution. Record meaningful contrary observations.

## Nugget schema (JSON)

```json
{
  "title": "Explicit subscription reconstruction",
  "type": "heuristic",
  "opinion": "Prefer explicit subscription reconstruction for stateful IPC clients",
  "context": {
    "situation": "A core process restart leaves live UI subscriptions",
    "intent": "Recover state without losing unrelated sessions",
    "constraints": ["Persistent state must survive", "No unrelated session restart"],
    "conditions": ["Stateful clients with ephemeral subscriptions"],
    "exceptions": ["Stateless request-response clients; applicability untested"],
    "outcome": "Transparent reconnection caused inconsistent subscriptions"
  },
  "rationale": "Reconstruction makes ephemeral ownership explicit",
  "confidence": "moderate",
  "confidence_rationale": "One observed failure, no comparative benchmark",
  "scope": {
    "mode": "local",
    "components": ["#c12"],
    "paths": ["src/runtime/ipc"],
    "rationale": "The opinion depends on these implementation boundaries"
  },
  "evidence": [{"kind":"goal","ref":"#g42#r8","observation":"Recovery scenario failed before reconstruction"}],
  "counterevidence": [],
  "author": "curator-session-id"
}
```

This example is illustrative, not actual evidence. Evidence kinds: goal, task,
lane, handoff, source, test, user, external. Cite exact revisions, immutable
commit/path or attributable user statement when available. The CLI validates
shape, not the truth of evidence. Confidence: low/moderate/high. Types: heuristic,
preference, pitfall, pattern, hypothesis, tradeoff. Scope: local/global/time.
Scope paths are literal repository-relative prefixes, not glob expressions;
resolve component source refs to paths before recording. Use explicit unknowns
where evidence is absent rather than claiming unsupported conclusions.
For direct user capture, use the Curator interview and explicit confirmation.

## Freshness and lifecycle

F = 100 * 2^-(days / T + 0.8 * local_churn/local_baseline_LOC +
0.2 * global_churn/global_baseline_LOC). Defaults: 90 days; 80% local,
20% global. Global-only uses global ratio; time-only omits code churn.
Count gross added/deleted text lines along first-parent integration history;
a merge counts its delta against its first parent, not the merged commits again.
Renames count as delete/add in this first iteration. Exclude documentation,
agent docs, local state, common generated/vendor directories and lockfiles;
binary content has no line count. Dirty worktree changes are not counted and are
flagged. Rewritten or non-first-parent baseline returns unknown freshness.
Project-specific overrides can be placed in local knowledge/policy.json under
the resolved Lanes store: half_life_days, local_weight, stale_below, expired_below.
Defaults: fresh >=80, current >=50, aging >=25, stale >=10, expired below 10.
Expired is excluded from default recall; `recall --all <context>` includes
archived/expired. Unknown and dirty scores require caution. The CLI uses
append-only local journals, optimistic revisions and short locks.

`lanes knowledge gc` lists stale, expired, unknown and challenged records.
Inspect before taking action. `revise <id>` accepts expected_revision, reason,
and a complete record as above with new evidence. It sets a new baseline only
after substantive review. `archive <id>` accepts expected_revision, actor,
and reason. Archive is non-destructive; use history/show to inspect it.
Use `lanes curator plan [--all]` to find pending completed record revisions
and architecture work. `checkpoint` takes stream (architecture or knowledge),
current clean commit, summary, and records (array of ref/revision pairs for
knowledge; empty for architecture). Checkpoint only completed analysis.
Separate source facts and opinions even when discovered in one session.
The CLI is not a scheduler; invoke the Curator skill for interpretation.

## Manager and worker cadence

Before material planning, discover affected architecture and recall opinions using
current intent and conditions. Use the existing Goal behavior field by default
for observable changes. At Goal acceptance or Lane closure, perform or request
bounded incremental curation through Lane Curator when authorized and capacity
permits. Workers return failed approaches, counterevidence and observed results
before folding. A standalone worker checks incremental curation on acceptance.
Report deferred work instead of claiming automatic reflection. Protect the user's
attention and maintenance budget; never silently narrow the agreed outcome.
