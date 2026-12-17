# Lanes records and optional Paseo execution

This is the shared procedure for ordinary dev agents, direct user steering,
and Lane Manager handoffs. Use the installed interfaces you actually have;
inspect tool schemas and CLI help before using a version-dependent capability.
An assigned dev agent implements its outcome and maintains its records. It
does not need to become Lane Manager, spawn a replacement, or claim a Lane.
Lane Manager separately retains its coordination-only, top-level delegation,
task-coverage, authorization, and management-claim policies.

**Delegated Lane workers in Paseo must be visible, top-level Paseo agent tabs.**
This is a host rule, not a provider rule. A Copilot-backed Paseo agent follows
the Paseo rule, not GitHub Copilot App's session hierarchy. Never substitute
provider sub-agents, Paseo children, hidden sessions, or one-shot helpers.
The prohibition is unconditional for every provider, model and purpose,
including helper, research and fallback paths, and it overrides any generic
delegation rule. A blocked top-level launch leaves the assignment
undispatched rather than falling back. Host enforcement is advisory:
verified against the `@getpaseo/plugin` 0.11.2 contracts, the `agent.create`
before-hook receives only session config and env (no parent identity), parent
identity appears only on the post-create `agent.created` event, and lifecycle
handlers cannot veto creation — so identity readbacks and visible tabs carry
the rule. Report observed sub-agent workers as policy violations; never
quietly adopt their output.

## Distinguish the sources

- **Planning:** the plugin reads `lanes board --json` from the selected Git
  repository's shared Lanes store. Update records through the Lanes CLI, never
  raw journals or a parallel UI store. Linked worktrees share that store.
- **Activity and navigation:** the plugin reads the selected Paseo host's
  workspace/agent directory. An `in_progress` Goal can have no running agent;
  an idle, failed, or input-blocked session is different from active execution.
  Idle or finished-but-unclosed agents still occupy resources. A stopped agent
  is not evidence that its Task is complete, accepted or natively closed.
- **Association:** an observed session/workspace is attached to an exact work
  record by native Paseo labels. Titles and Lanes `owner` prose do not make
  that link. A Task binding is not an automatic binding to its parent Goal.
- **Management:** durable Lane claims are separate from work execution. They
  survive disconnection. Contributing to an agreed Goal/Task requires no Lane
  claim; strategic Lane management still requires its own authority/procedure.

## Maintain the work contract

Read the complete qualified Goal/Task, linked contracts, scope, criteria and
blockers. Reuse the current request/authorization. A direct bug/feature request
can be implemented by the current dev agent; no manager session is required.
Create or amend the bounded Task request before implementation when needed.
Preserve historical IDs and request revisions. Use the goal for coordination
and cross-task decisions, and tasks for independently acceptable changes.

Use actual supported commands, for example:

```sh
lanes view '#g1#t1' --json
lanes task update g1 t1 --file task-request.json
lanes task status g1 t1 in_progress
lanes task update g1 t1 --file task-result.json
lanes task accept g1 t1 --file task-acceptance.json
lanes view '#g1#t1' --json
```

`task-request.json` can set `owner` to the actual execution identity and amend
`blocked_by` to reflect real dependencies. Do not clear blockers simply to run.
Record an execution destination that another agent can identify; that owner
field is coordination metadata, not the runtime association below. Keep a
truthful result/record while working or blocked. Acceptance requires the checked
artifact, actual accepting actor and criterion evidence under the main Lanes
skill; administrative status alone is insufficient. Update the Goal's plan or
record when coordination/outcome changes. Use expected revisions when supported.

## Discover identity and bind the actual session

For the native Paseo tools, the supported sequence is:

1. Identify the actual session you are authorized to use. In a Paseo agent,
   `PASEO_AGENT_ID` is an observed candidate ID, not a fabricated display name.
   Read `get_agent_status({agentId})`: the returned snapshot includes `id`,
   `cwd`, `workspaceId`, current `labels` and actual runtime status. Use
   `list_agents` to discover candidates when needed, not as a polling loop.
2. Read `list_workspaces({})` and match the snapshot's `workspaceId` to the
   returned `workspaceId`, `cwd`, and **`projectId`**. Verify the actual project
   and selected workspace belong to the repository/worktree being worked on.
   The Paseo project ID is not Lanes config `project_id`, a title, or a guessed
   hash. Resolve ambiguous repositories/workspaces before writing a binding.
3. Read the exact Lanes ref, retaining any namespace, and select its real kind:
   `goal` for a whole-Goal owner, `task` for a bounded Task, or `lane` only for
   actual Lane management. Read current labels immediately before an update.
   With `update_agent`, merge the three fields below into those fresh labels;
   preserve every unrelated key. For example, a tool invocation constructed
   from observed values has this shape (variables are not literal IDs):

   ```js
   update_agent({
     agentId: observedSessionId,
     labels: {
       ...freshSnapshot.labels,
       "lanes.ref": qualifiedRecordRef,
       "lanes.projectId": observedWorkspace.projectId,
       "lanes.kind": recordKind,
     },
   })
   ```

4. Reread `get_agent_status({agentId})` and verify the exact triple, session,
   workspace and repository. New launches need this readback too, even if the
   launch path sets labels automatically. Report success only for what was
   observed. An ordinary dev agent can now continue its direct assignment;
   a coordinator reusing another session sends the complete outcome through
   `send_agent_prompt` within existing authority and reports actual handoff.

For shell-only environments with the installed Paseo CLI, inspect
`paseo project ls --help`, `paseo agent update --help`, and `paseo ls --help` first.
Resolve the executable from the host's `PASEO_CLI` when provided, or
`command -v paseo`; examples use `paseo` as shorthand for that actual executable.
An app-bundled CLI may not be on PATH. Do not invent an installation path.
Current supported equivalents include `paseo project ls --json` to discover
actual registered project IDs and `paseo agent update <actual-agent-id>` with
repeated `--label key=value` add/set flags. Read back the exact association and
match the actual agent ID. Substitute observed values; do not copy placeholders:

```sh
paseo agent update '<actual-agent-id>' \
  --label 'lanes.ref=<qualified-ref>' \
  --label 'lanes.projectId=<observed-project-id>' --label 'lanes.kind=<kind>' --json
paseo ls --global --label 'lanes.ref=<qualified-ref>' \
  --label 'lanes.projectId=<observed-project-id>' --label 'lanes.kind=<kind>' --json
```

The compact list omits the complete label map and workspace ID. Use a native
snapshot/workspace API when those need inspection; never pretend the compact
list supplied missing metadata. If no supported discovery/write/readback route
is available, report that integration limitation and continue authorized record
work rather than inventing flags or claiming association succeeded.

`paseo inspect <actual-agent-id> --json` exposes `ParentAgentId`. Verify null
parentage when a top-level dev-owner handoff is required; do not infer it from
workspace placement or a visible tab. A child must not present itself as a
top-level execution owner. The existing Lane Manager role policy determines
which sessions it may choose; this procedure does not grant it child creation.

## Direct steering, reuse, and limitations

A user may steer the current dev agent directly. Keep its Task/Goal records
and binding aligned with the agreed outcome. Continue the same session only
within its still-active bounded assignment. Fold it promptly when finished;
do not retain it idle for possible new work. Do not steal another owner's
session or silently relabel an unrelated active outcome. A single `lanes.ref` cannot
represent several simultaneous Goals. Use separate authorized owners or actual
supported multi-record association; do not claim nonexistent aggregation.

When a Lane Manager is explicitly asked to continue in `codex`, `claude`, or
`opencode`, the manager's provider-specific worker replacement exception takes
precedence over ordinary session reuse. Follow the canonical
[Lane Manager provider-continuation procedure](../../lane-manager/SKILL.md#explicit-continuation-in-a-provider):
request a checkpoint, then use a supported non-destructive pause or
cancel-current-run action for every running dev it manages and verify
quiescence. If no checkpoint arrives, preserve the available transcript and
workspace state and record missing context. Recreate workers in the requested
provider with the same unfinished contracts and revision pins, then update the
current advisory worker association after verifying the replacement identity.
This exception is specific to that manager request;
it does not authorize replacing another manager's worker, a standalone dev
outside that manager's scope, or an unrelated session. Continue to use the
current host's supported session lifecycle and readback capabilities; this
reference does not imply that every host exposes pause or suspend.

Preserve labels from the freshest read and read them back. Full-map replacement
APIs without revision/CAS support cannot guarantee against a concurrent writer
between read and write; coordinate a single binding writer, report conflicts,
and use atomic revision support if the installed interface provides it. Do not
invent CAS flags. Binding success alone does not prove the Go to agent action
renders. If a concrete UI problem remains, send the observed binding/workspace
and reproduction details to the responsible UI dev owner; preserve the host's
computer-use and external-message authorization rules.

## Configure a new session only when needed

Current dev agents do not need a new session merely to update assigned work.
Continue a suitable top-level owner only within its current still-active bounded
assignment. An explicit provider-continuation request may require replacing its
managed running devs as described above. Fold the owner promptly when its
assignment ends; new work after completion needs a fresh authorized owner.
Materialize the requested provider/model, permission mode, thinking and feature
values from live discovery. An optional plugin-owned role supplies instructions
and skill references; its model order and per-model effort come from the shared
Routing policy (see [plugin-owned roles](#plugin-owned-roles-and-the-workspace-environment)).
Automatic ranked routes require fresh host usage below the configured handoff
threshold. Unknown or stale usage blocks that route. An explicit manual launch
remains a user-selected override and is checked by the shared launch validator.
Native Paseo profiles are not a required input.
Workspace choice follows the request/settings, not a universal isolation default.

For a new manager, read `lane_manager_model` and
`lane_manager_reasoning_effort`; for a new dev owner, read `lane_dev_model` and
`lane_dev_reasoning_effort` from the Lane project's effective configuration.
An explicit user choice for that Lane or worker takes precedence. These saved
preferences do not change an existing or resumed manager; preserve its current
model and effort.

Lanes stores a model ID, while Paseo launch requires a `provider/model` pair.
For automatic plugin routing, let the role resolver map that policy to the
live provider catalog. For a deliberate manual model choice, use live `options`
output to find a ready provider that exposes the exact preferred model ID. Do
not invent a provider prefix or assume every host has the same catalog. Resolve
reasoning effort through the selected model's discovered `--thinking` options.
If the preference is unavailable, select a supported role-appropriate model and
effort from the live results; use the only available model or provider default
when no tier comparison exists. Disclose requested and selected values and do
not rewrite the stored preference. If no launchable provider/model or native
default exists, report that actual capability blocker.

From the Lanes checkout on Node.js 22.18 or later, the supported top-level
launch path is the Lanes Paseo CLI (or its plugin launch dialog):

```sh
node plugins/paseo/cli.js options --project . --provider codex
node plugins/paseo/cli.js options --project . --provider codex/gpt-6.1-sol
node plugins/paseo/cli.js start --project . --ref '#g1#t1' \
  --workspace '<observed-workspace-id>' --dry-run --json
```

When neither `--provider` nor `--role` is supplied, `start` infers the
plugin-owned `lane-manager` role for a Lane and `lane-dev` for a Goal or Task.
The role RPC applies saved Routing ranks, quota checks, model effort, and
provider-scoped role defaults. Inspect the dry-run resolution, then run the same
command without `--dry-run` when authorized. Use `--role <id>` to select another
plugin role. Use `--provider <provider/model>` only for an intentional exact-model
override. Combine it with `--role <id>` to retain that role's instructions;
`--provider` without `--role` uses the manual launch path and adds no role
guidance.
Model-specific `--thinking`, `--mode`, `--permission`, and `--feature` options
require `--provider`; omit them to use the saved role route. `--speed` is only
available on the manual provider path (pass the feature explicitly with a role
and provider). Lanes offers Normal and Fast for Codex when advertised by Paseo.
Flex is not supported by Lanes, even if the native provider catalog lists it.

An installed Lanes plugin reports native child creation by a registered manager
of an enabled workspace and steers that manager back to the routed launcher.
This is detection after creation, not a veto: Paseo exposes parent identity in
the post-create event, not the pre-create request. The notice does not interrupt,
archive, or replace the child. It does not cover unassociated managers or
top-level native launches without a host-reported parent.

The CLI and plugin start workers as normal workspace agents without a parent,
then verify the returned session and workspace before sending the kickoff.
Generic provider sub-agents are not Paseo tabs, even when their parent is.
Use native `paseo inspect <agent-id> --json` to confirm `ParentAgentId: null`
and non-archived state. Check the visible workspace inventory for the same
agent ID, workspace, and exact work binding before reporting a launch. A
creation receipt alone does not establish that the worker is running or
user-steerable. If native launch or readback fails, reconcile the observed
state and report the blocker. Never substitute a child or retry an ambiguous
launch blindly.

## Change a running worker's model or effort in place

Use a supported in-place change to correct a running worker's model or effort
while preserving its current session and assignment. Read its current provider,
model and effort first. Validate requested IDs with the current provider's model
catalog or provider inspection, then apply the change between turns where
possible. Read back the same agent's effective model and effort before reporting
success. The existing session, context, Task binding, attribution and owner
association remain in place; tell the worker what changed and why. Do not stop,
interrupt or relaunch a worker just to change its model when an in-place control
exists. Leave a model or effort directly chosen by the user in that worker's tab
alone. If no supported in-place control exists, preserve the current setting
and disclose the limitation.

On this host, the Paseo agent tool `update_agent` accepts
`{ agentId, settings: { model, thinkingOptionId } }`; its namespaced form is
`paseo_update_agent` (listed here as `mcp__paseo__update_agent`). Validate IDs through `list_models({provider})` or provider
inspection. Read back with `get_agent_status({agentId})` or `paseo inspect
<agent-id>`. The public CLI `paseo agent update <id> --help` exposes
`--thinking <id>` but no model flag, so it cannot perform a CLI model change.

The checked-in plugin pins `@getpaseo/client` 0.11.2. Its `DaemonClient` type
declares `setAgentModel` and `setAgentThinkingOption`, but `PaseoApi` and
`PaseoAgentHandle` expose no per-agent runtime setting mutation. The handle's
`patch` accepts only daemon-level `MutableDaemonConfigPatch`; it does not apply
per-agent model or thinking changes. Do not bypass this boundary by constructing
a raw `DaemonClient`; without a supported host tool, retain the current setting
and disclose the limit. An in-place change continues the existing assignment and
does not invoke **Explicit continuation in a provider**. If that separate
continuation is otherwise required, retain its checkpoint, preservation and
ambiguous-session safeguards; it is not a workaround for missing update support.

Examples of provider/model/settings are illustrative: use values returned by
live discovery. The provider-only query lists ready models and permission modes;
provider/model queries include thinking/features. Add `--thinking <id>` to
discovery when feature availability depends on thinking. Full access is the
default where supported; `--permission restricted` selects a matching restricted
mode and `--mode <id>` chooses an exact discovered provider mode. Missing requested
modes are a real choice/blocker, not permission to substitute a default.

Inspect the preview's exact ref, prompt, workspace action, `config.modeId` and
feature values. `--workspace <id>` selects a current/existing workspace;
`--base <branch>` selects the base for a requested new worktree. Without a
matching workspace the CLI proposes a new worktree; do not accept that if the
request calls for current-workspace execution. Lane launches additionally need
the actual observed app host ID in `--host-id`, even for a dry run; use Lane
Manager for strategic management and claim/authority policy. Goal/Task launches
require neither Lane ownership nor that host-ID option.

Within the user's authorization, run the same start command without `--dry-run`,
then verify actual returned parentage, workspace and binding. Lane Manager must
first resolve its delivery-mode choice or honor the user's explicit selection.
The planning-validation path permits no worker launch before user approval.
Once execution is authorized, do not add a routine start confirmation.
Explicit plan/defer/queue instructions and real blockers still override
execution. The checkout CLI uses an unscoped
workspace SDK route. Agent-scoped `create_agent` and `paseo run` create children
even in another workspace, so are not substitutes for a top-level-owner launch.
Dev owners follow Lanes' Task-level parallel execution guidance when assigning
their own sub-agents within their role and authority; those workers do not
replace the verified top-level owner or imply a new Lane management claim.

## Resource coordination and folding

Keep the manager's resource channel current throughout the Lane. From the
installed full Lanes checkout, use the observed native manager identity:

```sh
node plugins/paseo/cli.js resources --manager '<observed-manager-id>' --action status
node plugins/paseo/cli.js resources --manager '<observed-manager-id>' --action status --watch
node plugins/paseo/cli.js resources --manager '<observed-manager-id>' \
  --action reserve --count 1 --request-id '<request-UUID>'
```

Keep one `--watch` stream for the manager to receive status/inbox updates every
15 seconds; use the harness's supported long-running-process interface and
stop that stream when the manager ends. Also read fresh status at planning
boundaries and before every dispatch. Reserve
before launch, honor the returned grant, then report actual created agent IDs
against the returned reservation. Reuse request IDs on retries, and reconcile
ambiguous launches before another attempt. Release an unused reservation or
report actual verified closures; do not release capacity merely because a
worker is idle or has returned a result.

```sh
node plugins/paseo/cli.js resources --manager '<observed-manager-id>' \
  --action report --reservation '<issued-reservation-id>' --agents '<observed-dev-id>'
node plugins/paseo/cli.js resources --manager '<observed-manager-id>' \
  --action release --reservation '<unused-reservation-id>'
```

Check whether resource management is enabled before following any resource-manager instructions. In Paseo, run `node plugins/paseo/cli.js resource-status` from the installed plugin checkout on the target host. If disabled, ignore resource-manager notices and instructions, skip live reservations and reporting, and use the configured worker limit with explicit user ceilings and native quotas. Normal worker handoff and folding still apply.

Fresh enabled resource-manager capacity replaces `lane_max_active_agents`.
Use its stored default of 5 only when the manager is unavailable, stale or
disabled. Explicit user ceilings and native quotas still apply. Keep reporting
launches, handoffs, folds and failures so the resource manager can update grants;
do not treat a one-time status read as an ongoing allocation.

Provider-continuation replacement must account for the original sessions while
recreating workers. First checkpoint and pause every managed running dev, then
verify each is quiescent, including settling or inspecting outstanding tools and
background writes. Native idle status and no active turn alone do not prove the
workspace is quiescent; treat unknown write activity as pending. A paused or idle
original still occupies capacity until its native runtime is closed; do not
assume pausing frees a slot. Read fresh resource status and reserve only the
replacements that the live grant permits.
If the live channel is unavailable, stale or disabled, use the configured
`lane_max_active_agents` fallback and respect explicit user ceilings and native
quotas. Where available capacity is insufficient, retain originals paused when
possible. To release capacity for a replacement, persist the latest
`reassignment` context on the respective Goal and get manager acknowledgment.
When the resource channel is available, deliver and acknowledge that handoff
through the channel; otherwise use `lanes handoff record` and have the manager
read the Goal attachment. Then use the supported normal native fold/closure and
verify runtime closure before counting the slot as free or reserving against it.
Preserve original workspace, transcript, Task IDs, attribution and unfinished
contract. If a fold or launch fails partway, keep verified replacements, leave
not-yet-folded originals paused, and report already-folded originals as closed
with their preserved context. Include the exact old-to-new mapping and any
ambiguous state. Never resume an original silently or launch on another provider.

Always fold a developer promptly after its bounded assignment is finished,
including during pending human Goal review. For normal completion or warning
pressure, send its latest context through the handoff command. This persists
Goal-attached context and makes it available to the manager's channel:

```sh
node plugins/paseo/cli.js handoff --manager '<observed-manager-id>' \
  --agent '<observed-dev-id>' --context-file /absolute/handoff-context.md \
  --reason completed --handoff-id '<handoff-UUID>'
```

Use `resource_warning` or `reassignment` for those normal handoff reasons.
Read `channel.pendingHandoffs` through `resources --action status`, including
the latest context and each respective Goal attachment. Acknowledge the read
handoff by supplying its ID to the fold action; do not close first or merely
assume the manager received a chat message. Normal folds also require fresh
native idle state after the developer settles its writes and other effects:

```sh
node plugins/paseo/cli.js fold --manager '<observed-manager-id>' \
  --agent '<observed-dev-id>' --handoff-id '<acknowledged-handoff-UUID>'
```

When the live resource condition is **critical**, use `fold` immediately without
a handoff ID. Do not wait for context, acknowledgment, attachment, checkpoint or
quiescence. The emergency path closes first and preserves already available
context on the respective Goals afterward, marking interrupted work incomplete.
Keep closure or persistence failures visible; they do not imply acceptance.

Paseo's native archive operation closes the provider runtime and removes its
agent tabs while retaining history. Verify the refreshed closed/archived state.
Detaching only removes a parent association, and stopping a turn is not a fold.
Provider subprocess/descendant guarantees vary: report missing process evidence
instead of claiming that every detached child process was terminated. Preserve
source, worktrees and transcripts. Other harnesses use their discovered native
close operation under the same [normal and critical folding policy](delivery.md#bounded-worker-assignments-and-retirement).

If this installed version lacks the resource channel, use the documented
fallback capacity and core `lanes handoff record` before supported native
closure. Do not invent commands or claim an unavailable live service.

## Plugin-owned roles and the workspace environment

The Lanes Paseo plugin keeps role definitions in host-scoped plugin settings.
A role is not a native Paseo profile, and this procedure never reads native
profiles. A role contains optional instructions and skill references. Its model
order and per-model effort are stored in the shared Routing policy: `manager`
and `dev` remain the Lane role keys, while each other role uses its ID. A role
with no model order keeps its existing role default. Custom-role effort is
specific to that role and model; when it is absent or no longer offered, the
provider model default applies. Older saved candidate and quota fields are
ignored while reading roles; opening or reading settings does not migrate user
configuration.

Role type describes responsibility, not permission or a model family. The
built-in planner is `lane-manager`. Built-in workers are `lane-dev` and
`design-engineer` (displayed as UX Engineer); the `deep-reasoning` and
`fast-implementation` presets are workers too. UX Engineer retains the
`design-engineer` ID so saved routes and user identity remain stable. Custom
roles may choose a supported type. For legacy roles without a type, infer
planner only for `lane-manager`; infer worker for every other role.

Ranked automatic routes use the shared provider handoff threshold and fresh
Paseo usage reports. Exhausted providers are skipped in order. Missing, stale,
future-dated or invalid usage is unknown and blocks that automatic provider
route. A manual provider/model selection is an explicit override and still goes
through the normal provider, permission and feature validator. Running sessions
are not reconfigured. When an existing session is promoted to Lane Manager, the
plugin sends `/lane-manager Proceed as the lane manager`; delivery failure is
reported separately from the saved assignment.

### Workspace Lanes environment

Workspace activation is plugin-owned and per host. The host settings
`lane-environment` (version 1) provide:

- `activateNewWorkspaces` (default true) and `firstAgentManager` (default true);
- `titleMode` (`emoji-topic` by default, or `role-name`) and `roleEmojis`;
- per-workspace `enabled` overrides, saved explicitly by the user.

Verified facts of the committed plugin behavior:

- Activation is per host. Existing workspaces are not adopted when the plugin
  reloads. Nothing is written to `AGENTS.md` or any project file.
- First-agent manager election is serialized within one daemon process. It is
  not a host-wide atomic compare-and-set. It fires for any first agent created in
  an activated workspace, including backend launches, not only for agents the user
  creates in the UI.
- Explicit manager assignment and explicit continuation are exposed via RPCs
  (`clips.lane-environment.status`, `.assign-manager` and `.continue`) and client
  controls in the plugin settings and composer. Activation settings are host-scoped.
- Runtime state (the current manager, pending claims, continuation and demotion)
  is kept in a Lanes-chosen state file. Paseo does not document a location for it,
  so do not describe that location as Paseo-guaranteed.

Manager continuation starts a new session in the same workspace and working
directory, with the checkpoint delivered as its first message. It preserves the
workspace, and the checkpoint and work references. It is not a native fork or a
transcript clone, and no fork metadata is exposed to the plugin. By default the
successor keeps the previous manager's provider and model; with the routed
continuation input (`autoRoute`, also exposed as `continue-manager --route-policy`
in the checkout CLI), the successor's role configuration is resolved through the
existing ranked role resolver, so the selected route may be a different provider
or model. The result reports `selectedRoute` (null when unrouted), a
`demotionNotice` of `sent`, `failed` or `skipped` (skipped in routed mode, which
starts no demotion-only turn on the exited provider), and limitations including
verified readback gaps.

At turn end, Lanes uses the provider-reported current context window to show a
timeline reminder at 25% used. This covers sessions in enabled workspaces and
sessions with an explicit Lanes work binding. Each session has one reminder row.
The reminder consumes no model turn. Continue unfinished work from a short
checkpoint or worker handoff. A provider without current context telemetry
produces no timeline reminder.

While the Paseo TypeScript SDK agent handle lacks an in-process rename method,
the public Paseo CLI (`paseo agent update --name <name>`) is available on the
daemon host. On explicit manager assignment or continuation, the plugin uses
the public CLI to apply the configured Manager title to the promoted session and
a bracketed `[former Lane Manager] <topic>` title to the previous manager.
This occurs only after same-daemon targeting is verified by comparing exact ID,
workspace, normalized working directory, and current name across both SDK and CLI
readbacks. Following the CLI update, readbacks from the refreshed SDK agent,
CLI list, and CLI inspect must all agree; if targeting or verification fails,
the plugin rolls back already-modified titles where safely possible and reports
explicit per-title applied and error status. Without same-daemon verification or
public CLI availability, operations fail closed and titles remain unchanged.

Known limitations: live daemon end-to-end execution and continuation idempotency
have not been exercised against a running Paseo instance; the plugin behavior
is validated in automated test suites with test fakes. No live plugin install or
daemon reload has been executed.

## When Paseo is absent

Use Lanes locally for authorized requests, owners, statuses, blockers, results
and acceptance. Runtime integration is optional. Report missing session/project
discovery, tooling or daemon access precisely; do not block unrelated engineering,
start a manager, fake a Lane claim, or infer a running agent from Lanes status.
Filesystem skill updates become visible through live links, but already-loaded
session instructions require explicit rereading; dissemination is not prompt
hot-reload or future compliance proof.
