# Provider quota awareness and failover (Paseo)

Provider routing is separate from model routing and reasoning self-assessment. Lane Manager owns provider selection, and dev agents retain their bounded Task ownership until a verified handoff. The durable user policy is stored in `lanes.config.json`; read it with `lanes config --user model_routing_policy`. It contains `providerOrder`, per-role qualified `modelOrder`, an optional per-entry `modelEffort`, `reasoningEffortOrder`, `warningThresholds`, and `handoffThreshold`. Change it persistently when the user asks for a durable routing change; do not substitute a one-turn override. Read/write provider-scoped role defaults with `lanes config --user --provider <catalog-id> <role-model-key>` and the same command with a value or `--unset`.

The policy shape is versioned and user-scoped. Example (replace the empty order with the user's chosen catalog IDs):

```json
{
  "version": 1,
  "providerOrder": [],
  "modelOrder": { "manager": [], "dev": [] },
  "reasoningEffortOrder": ["low", "medium", "high", "xhigh", "max"],
  "warningThresholds": [80, 90],
  "handoffThreshold": 95
}
```

Persist a requested change with `lanes config --user model_routing_policy '<JSON>'`, then read it back. `modelOrder` entries use exact `provider/model-id` values from the host catalog. `modelEffort` optionally pairs a ranked entry with a reasoning effort, as `{ "manager": { "codex/gpt-6.1-sol": "high" }, "dev": {} }`; each key must be ranked in the same role's `modelOrder`, and the effort must be one that model offers. An entry without one uses the provider/role default, and omitting `modelEffort` entirely is valid. Per-provider role defaults are separate and are the default models used when the model order has no entry for that provider. Legacy global model keys remain compatibility fallbacks; they do not replace provider-specific entries.

## Usage source and freshness

Use Paseo's host-owned usage reports (for example `paseo usage ls --refresh --json`, `paseo usage inspect <report-id> --refresh`, or a supported plugin SDK usage API). Do not scrape sidebar UI or assume a third-party usage plugin's private storage schema. Discover report/account/provider associations from the host; a display label is not proof that two provider identities share a quota. Do not infer missing quota windows as zero usage. Read the saved routing policy first; its warning and handoff thresholds are user-controlled.

The Lanes Paseo router reads the host-owned snapshot once per automatic routing decision and rejects quota evidence older than three minutes. If it reports stale usage, refresh with `paseo usage ls --refresh --json` on that host and retry resolution. No separate quota file or monitor is needed. The host reports the GLM Coding Plan as `glm`; that report applies to OpenCode `glm/...` models, not to unrelated OpenCode models.

Prefer the host's **five-hour quota window** (`five_hour`) for routing, warnings, and handoff. For Codex only, use its weekly window when no five-hour window is reported. A malformed or ambiguous five-hour window remains unknown and cannot be masked by weekly data; weekly and other windows are not substitutes for other providers. Tell the user when a configured warning threshold (default 80% or 90%) is reached, including provider, selected window, reading freshness, and the ordered next provider. At or above the configured handoff threshold (default 95%), do not start new work on that provider; choose the next eligible entry in `providerOrder` and that provider's saved role default, or its qualified `modelOrder` entry. A real provider refusal is still a blocker. If the applicable quota evidence is stale, failed, missing, malformed, or ambiguous, mark it unknown rather than assuming headroom or starting a handoff solely on that evidence. A refresh is a best-effort snapshot, not a guarantee of up-to-the-second availability.

## Selection

At each new work phase and meaningful active-Task boundary, refresh usage, compare against the saved thresholds and notify the user at each newly crossed warning level. Before a delegated launch, check quota headroom for the selected provider. Select the next eligible configured fallback that supports the required agent role, tools, permissions, model capabilities and task constraints. Never silently switch to an unapproved paid provider or bypass explicit provider restrictions. Consider remaining quota, user speed/cost preference and the ordered model/effort choices. If none qualifies, report the blocker and stop new dispatches. The settings UI and policy file do not create a background monitor: notices occur when an agent or user-triggered refresh actually checks usage.

## Boundary checks and managed continuation

This is boundary-triggered correction, not background monitoring. At the start of a work phase and before dispatch, refresh the durable policy and Paseo usage for the manager and relevant dev providers. Compare the selected quota window with the user's thresholds, using the five-hour window when present and the weekly window only for weekly-only Codex reports. Correct a same-provider model or effort mismatch through a supported runtime API when the exact host exposes one — on a Paseo host, the `update_agent` MCP tool with `{ agentId, settings: { model, thinkingOptionId } }`, verified by a `get_agent_status` readback — and see [model routing](model-routing.md#both-roles-reasoning-self-assessment) for the checked-in SDK limitation. Unknown, stale or failed evidence blocks automatic route selection and must be reported.

For Lane Manager continuity, reuse the plugin's `lane-environment.continueManager` protocol so the checkpoint, workspace manager association, successor title and native readbacks remain together. Prepare a durable text checkpoint with the current Lane/Goal/Task refs and revisions, decisions, current manager ID, each current worker ID and workspace, worker status and active write state, changed files, and next action. Do not replace worker IDs or bindings in the checkpoint. The successor is a new session in the same workspace; its role configuration is resolved by the existing ranked role launch resolver, including quota, model, permission and feature checks. The old manager must be idle before continuation. The plugin creates the successor idle, verifies its workspace and selected provider/model where Paseo exposes those fields, promotes the workspace manager association, and then sends the checkpoint. In routed mode it does not start a demotion-only turn on the provider being exited; the saved manager association and former-manager title convey the change. The workspace manager association is advisory runtime metadata, not a Lane claim, Task owner update or acceptance.

The same flow is operable from the checkout CLI:

```sh
node plugins/paseo/cli.js continue-manager --manager '<observed-current-manager-id>' \
  --workspace '<observed-workspace-id>' --checkpoint-file /absolute/checkpoint.md \
  --route-policy --expected-revision <observed-environment-revision>
```

`--route-policy` selects through the current user policy; without it, continuation keeps the old provider/model. The command refuses an active or input-blocked manager. Write the checkpoint first, let the current turn and its writes finish, then invoke from the host/CLI. The current SDK does not expose background-write inspection to the plugin, so manually ensure no background tool or process still writes to the shared workspace. A failed successor readback or checkpoint delivery keeps or restores the previous manager association and records the failed continuation for retry. A manager handoff changes only the workspace manager association; it does not rewrite Lane claims or the identities of existing workers.

At the policy threshold, the current manager prepares its own continuation proactively instead of waiting to be replaced: write the checkpoint file, end the current turn without new writes, and arrange the invocation below. A turn that ends the manager's session cannot itself run the later command, so the invocation needs a durable helper — a process that actually outlives end of turn, such as a host-owned terminal or the host's automation primitive. Where one exists, chain the wait and the command in that helper and verify each step:

```sh
paseo wait --json --timeout 900 '<observed-current-manager-id>'
# Verify the returned status is idle and no background write is still running, then:
node plugins/paseo/cli.js continue-manager --manager '<observed-current-manager-id>' \
  --workspace '<observed-workspace-id>' --checkpoint-file /absolute/checkpoint.md \
  --route-policy --expected-revision <observed-environment-revision>
```

`paseo wait` returns as soon as the agent reports idle; it does not inspect background tool processes, so confirm writes settled before continuing. Do not assume an ordinary shell command, in-turn background job, or sub-agent survives the manager's end of turn. If the harness offers no durable helper, preserve the checkpoint file and ask the host or user to run the exact `continue-manager` command after the turn ends. This stays boundary-triggered: do not schedule recurring checks, and do not claim a periodic monitor exists. Continuation never substitutes a sub-agent for a missing helper. On Paseo the successor manager dispatches only through top-level tabs; a blocked launch leaves the handoff undispatched.

Provider changes for an active dev require a manager-mediated, checkpointed continuation; do not treat a model update or interrupted turn as provider failover. For an active dev:
1. Detect threshold at a safe boundary or receive a quota-refusal signal. Notify the Lane Manager, without treating quota as task completion.
2. Request a bounded checkpoint and persist the exact Task/Goal context through the existing Lanes handoff record. Capture worktree/branch, current edits, tests, unresolved issues and next action. If the old provider is exhausted, use the last known durable state and inspect actual working-tree changes.
3. Quiesce the old session and confirm no active writes or external effects remain. Preserve ownership and authorization. Never have two writers active in the same worktree.
4. Resolve an eligible fallback provider/model using live host discovery. Start a new agent in the appropriate existing workspace/worktree with the persisted contract and checkpoint; read back its actual provider, model and session identity.
5. Verify continuation before folding the previous worker. If launch or verification fails, retain the checkpoint and report the blocker; do not claim failover success.
6. Record the association and reason, and keep the Lane Manager's existing resource reservation, folding and acceptance rules.

Avoid oscillation: do not switch back to a provider until its relevant limiting window resets and fresh readings confirm headroom. Limit automatic handoff attempts and avoid a provider-failover loop. Manager sessions themselves require a separately authorized continuity mechanism; a manager must not silently abandon ownership by spawning an unregistered replacement.

## Implementation boundary

This is a contract for future runtime wiring. Automatic threshold watching, safe handoff and cross-provider continuation require host-specific integration and tests; merely adding this reference does not activate them.
