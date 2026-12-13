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
and independent architecture/instruction worklists. `checkpoint` takes stream
(architecture, knowledge or instructions), current clean commit, summary, and
records (array of ref/revision pairs for knowledge/instructions; empty for
architecture). Instructions also require the audit fields below. Checkpoint only completed analysis.
Separate source facts and opinions even when discovered in one session.
The CLI is not a scheduler; invoke the Curator skill for interpretation.


## Manager and worker cadence

Before material planning, discover affected architecture and recall opinions using
current intent and conditions. Use the existing Goal behavior field by default
for observable changes. Workers return failed approaches, counterevidence and
observed results before folding. Never delay a required fold or delivery gate
to wait for curation. Protect attention and maintenance budget; never silently
narrow the agreed outcome.

Lane Manager proactively checks and offers curation at the following set points.
Use the actual repository, not a global store:

| Point | When to check |
|---|---|
| start | First start or resume: offer an initial baseline if incomplete. Check missed scheduled review on resume if no initial offer is due. |
| goal-accepted | After each accepted Goal: offer when at least three completed Goal revisions await consolidation (configurable). |
| lane-closed | After closing a Lane: offer when a completed Lane revision is pending. |
| idle | Before planned long idle, handoff or session shutdown: offer if work remains. |
| scheduled | Once per configured nightly or weekly window, even without new Goals, for GC and instruction audit. |

Use `lanes curator due <point>` for a read-only check. At an actual user-facing
offer, call `lanes curator offer <point>`; only present it when the result says
offer:true. This records the offer atomically and avoids repeated prompts for the
same backlog or scheduled window. State why it is due, which three streams will be
reviewed, that project-local instructions may be rewritten, and the proposed
commit/delivery scope. Offer run now, defer, or skip. Ask at a natural boundary,
not between every Task. When a user has already authorized that exact curation,
do not ask again. Record actual acceptance, decline or deferral with
`lanes curator respond --file response.json`:

```json
{"offer_id":"<returned offer ID>","decision":"accepted","actor":"<actual decision maker>","reason":"<observed consent and scope>"}
```

A declined/deferred or unanswered offer is not authority. A previously offered
backlog is not prompted again until the work changes or a new scheduled window;
the user can explicitly invoke Curator at any time. A standalone worker can
use these checks at its own acceptance/idle boundaries, but a delegated worker
returns evidence to Manager. If no host delegation exists, the current agent
may perform the authorized pass itself using Lane Curator. Respect current
resource grants, quotas and user limits. Do not spawn a permanent idle agent.

Nightly is the recommended default regular cadence. Weekly is available for
lower-activity projects. Both default to 02:00 local; weekly defaults to Monday.
Use the project setting, not a hard-coded nightly trigger. Offer a
standing opt-in to a verified host-native scheduler matching the configured cadence when the user has
not already chosen a schedule. Explain that it may consume model capacity,
inspect local history, and rewrite scoped project instructions. Only configure
a real supported scheduler after explicit consent; retain its actual ID, project,
time zone, scope and commit authority. Do not use CI as a substitute for local
history or send records to an external service. If no scheduler is available,
say so and check the missed scheduled window on the next active Manager session.
A time-window check never launches a model. Do not claim a schedule exists just
because a cadence policy or offer is stored. Scheduled runs use the same
worklist, capacity, scope and validation rules; skip a completed window, defer
while the worktree is dirty, and record actual outcomes. The CLI provides offer
state, not a distributed lease or scheduler.

Change the project cadence with `lanes curator schedule nightly` or
`lanes curator schedule weekly --day monday --hour 2 --time-zone Europe/Amsterdam`.
Without arguments, schedule prints the effective settings. Unspecified options
retain their values. Setting the cadence persists local policy, not approval to
install or modify a host scheduler. If one already exists, reconcile it using
its supported interface and explicit authorization. Event-driven offers remain
active for either frequency. Use `lanes curator due scheduled`; legacy nightly
and weekly point aliases also respect the configured frequency.
Optional local `curator/policy.json` under the resolved Lanes store:
`goal_batch` (default 3), `frequency` (nightly or weekly), `weekly_day`
(default monday), `nightly_hour` (default 2, 0-23), `time_zone` (IANA zone,
defaults to host local). Read with `lanes curator policy`; inspect decisions with
`lanes curator offers`.

## Instruction maintenance

The third curation stream is project instructions. Architecture remains facts;
knowledge remains fallible opinions; instructions are intentional operating
guidance. Full curation includes actual authorized rewrites, not merely a
proposal queue. Keep separate worklists/checkpoints; a knowledge checkpoint does
not consume an instruction review.

Read current project instruction files and the relevant historical evidence.
Update obsolete commands and references, consolidate repeated guidance, resolve
contradictions, clarify scope, and encode robust procedures. Remove guidance
that no longer applies. Do not convert an opinion into a mandatory policy just
because it is fresh, frequently retrieved, or supported by one experience.
Retain uncertainty and exceptions in knowledge. An explicit user instruction
or independently verified procedure may justify an instruction change.
Preserve existing authority, security, approval and permission boundaries;
require explicit approval for changes to them or to user-authored intent.
Never modify global/user-installed or unrelated skills as part of a project
pass. Resolve the real location of each file; do not edit through links to
other repositories or installed skill libraries. Keep the primary skill short; move detail into references.

Record the clean base commit before edits. Inspect the diff, coordinate writers,
validate current CLI commands, references, host size limits and affected checks.
Do not silently rewrite active work contracts. Commit only with the ordinary
project delivery authority; no automatic push or merge. The instruction receipt
requires the actual resulting clean commit, the base commit, summary,
records reviewed, authorization, and every changed instruction path in that
range with rationale, evidence and validation. Paths cover project AGENTS.md,
CLAUDE.md, GEMINI.md, recognized repository skill/instruction Markdown, Copilot
instructions and Cursor rules. For a no-change pass use base=current, changes=[].
The CLI checks path and Git-range coverage and metadata shape, not whether the
evidence is true or the actor has actual authorization.

```json
{
  "stream": "instructions",
  "commit": "<verified resulting commit>",
  "base_commit": "<clean commit before edits>",
  "summary": "Corrected project test invocation",
  "records": [{"ref":"#g001","revision":4}],
  "authorization": "<actual approved curation and commit scope>",
  "changes": [{
    "path":"AGENTS.md",
    "rationale":"Replace a command removed by the current runtime",
    "evidence":["#g001#r4","<source commit/path>"],
    "validation":["<actual check and result>"]
  }]
}
```

Use `lanes curator checkpoint --file receipt.json` after verification.
If an instruction rewrite changes HEAD, take the architecture checkpoint against
the final verified commit. Keep Git history and the local receipt for rollback
and provenance. Report deferred/failed work, not a successful checkpoint.
