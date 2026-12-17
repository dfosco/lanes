# Model routing and reasoning policy

This reference defines two independent decisions. Model routing is owned by Lane Manager when assigning a dev. Reasoning self-assessment is owned by each active agent for its own session. Neither decision changes authorization, task ownership, or acceptance rules.

## Manager: initial model routing

Before launching an authorized Lane Worker, assess the bounded work contract, not just its title. Consider uncertainty, coupling, known dependencies, user speed/cost preference, available models and supported host capabilities. Choose the least costly capable model; do not infer capability from a model name alone.

Before every worker creation, make a brief internal model-and-effort decision on top of this policy: assess the bounded contract, map it to the policy tiers, select the intended model and effort, and compare that choice with the route resolver's dry-run result. Do not accept the first eligible route without checking it against the reasoned choice. Explicit user choices for a Lane or worker and the user's durable saved policy take precedence; do not override or rewrite either. Resolve a difference only through an intentional override already permitted by the Lane Manager skill and consistent with those user choices; otherwise use the routed choice and disclose the mismatch. This is part of the batched dispatch-minimum checks, not a new approval gate or reason to delay launch. Record the selected model and a one-line reason in the kickoff or handoff. Report requested, launched, and host-reported effective values separately. If the effective model or effort differs from the reasoned choice, correct it in place where supported or report the mismatch; never ignore it. Report the choice and one-line reason, not the internal deliberation.

For Paseo launches through the Lanes plugin, let the plugin apply the durable `model_routing_policy`. A plain start infers `lane-manager` for a Lane and `lane-dev` for a Goal or Task; it submits the role to the plugin's ranked route resolver, which checks provider readiness and quota, then applies each ranked model's saved `modelEffort`. If a built-in Lane role has no qualified model order, its saved provider order and provider-scoped role defaults determine the fallback. Do not translate a saved preference into a manual `--provider` override. Inspect the dry-run resolution and native launch readback to confirm the selected provider/model and effort.

For other launch surfaces, or when deliberately selecting an exact model, read the durable `model_routing_policy` (`lanes config --user model_routing_policy`) and resolve provider-scoped role defaults using the actual provider ID, for example `lanes config --user --provider codex lane_dev_model`. The saved provider order is the eligible fallback order; the role's qualified model order overrides that provider's default when present. A `modelEffort` value saved for that ranked entry is the effort to launch it with, when the model still offers it; otherwise fall back to the provider/role default effort. The JSON `reasoningEffortOrder` is the user's persistent low-to-high ordering for supported effort IDs. A direct user request to change this policy is durable: update the user config via the Lanes CLI and read it back. Do not turn that request into a temporary session-only override. Project-specific values still take precedence for that project.

The user-scoped command prints the discrete, validated Routing JSON consumed by the Paseo plugin. The plugin reads and saves this same object through `lanes config --user model_routing_policy`; provider-scoped role defaults remain separate keys in the same user config and are preserved when Routing changes.

At safe work boundaries (before dispatch, when beginning a new Task, or when ending a turn), refresh the saved policy and reconcile the live manager and dev model/effort against it. Correct the next eligible choice promptly. For the Paseo controls, limits and readback sequence, follow [the in-place update procedure](paseo.md#change-a-running-workers-model-or-effort-in-place). Across hosts, only update a running session through a supported capability for that exact host and agent, after validating provider options and reading the effective setting back.

On a Paseo host, `update_agent` accepts `{ agentId, settings: { model, thinkingOptionId } }`; validate IDs with `list_models({provider})` or provider inspection and verify them with `get_agent_status({agentId})`. The public CLI supports only `paseo agent update --thinking <id>`, with no model flag. The plugin pins `@getpaseo/client` 0.11.2: its `DaemonClient` declares per-agent model/thinking setters, but `PaseoApi` and `PaseoAgentHandle` expose no per-agent runtime setting mutation (`PaseoAgentHandle.patch` accepts daemon-level `MutableDaemonConfigPatch`). Do not bypass this boundary with a raw client. See the [Paseo procedure](paseo.md#change-a-running-workers-model-or-effort-in-place) for the controls' source details.

The checked-in Paseo plugin pins `@getpaseo/client` 0.11.2: `agent.send` accepts only `activeTurnBehavior: "interrupt" | "steer"`, and the SDK documents the omitted option as interrupting — the `SendMessageOptions.activeTurnBehavior` doc comment (`client/dist/daemon-client.d.ts`) reads "What happens when the agent is mid-turn. The daemon interrupts the turn when omitted." Send a routine notice to an idle session with a plain `send(text)`; pass `"steer"` to join a turn the session already restarted instead of killing it. A newer SDK or host tool may expose a queued behavior; use it only where actually available, otherwise disclose the limitation. An interrupt stops a turn but does not prove outstanding writes have settled. Never use an interrupt as a substitute for a checkpoint, quiescence readback, or verified continuation.

### Model selection cases

| Situation | Required action | Launch decision |
|---|---|---|
| Resume or reuse the current manager | Preserve its current model and effort; do not apply saved manager preferences | No new selection |
| Spawn a new manager session | Use a specific user choice, else effective manager preferences | Set only at creation |
| Spawn a dev worker | Use a specific worker/Lane choice, else effective dev preferences; prefer a lower tier only when supported evidence permits comparison | After capability discovery |
| Preferred model is absent from the current catalog | Select a supported role-appropriate fallback or use a native default; disclose and preserve the saved preference | Continue if launch remains supported |
| Model catalog or effort choices cannot be discovered, but launch exposes a native default | Omit the unsupported field, disclose the unavailable evidence and let the native default apply | Continue if launch remains supported |
| Preferred effort is unsupported for the selected model | Select a supported effort or omit it for a native default; disclose and preserve the saved preference | Continue if launch remains supported |
| Only one model is available or model tiers cannot be ranked | Use the available choice or native default; disclose that lower-tier comparison was unavailable | Do not block on ranking |
| Launch result may have created a session | Read back host state and reconcile before another launch | No retry while ambiguous |
| Native launch capability or credentials are missing or denied | Report the actual blocker; model fallback does not replace the capability | Stop affected dispatch |

Suggested starting tiers (override with configured preferences and actual host options):
- Routine and well specified: Luna 6, low reasoning.
- Normal implementation: Luna 6, medium.
- Complex implementation or uncertain debugging: Luna 6, high.
- Architecture-heavy work requiring stronger planning: Sol 6.1, medium or high.

These are recommendations, not a hard-coded allowlist. Discover supported provider/model/reasoning IDs. The manager selects the initial dev model; the dev does not independently escalate to another model family. If a model or effort change is needed during execution, request the manager's routing decision. The manager may update the existing worker in place where the host supports it; preserve the current setting and disclose the limitation when it does not. Record the chosen model and reason in the handoff, not as a new mandatory Lanes record type. Read back the effective launch configuration; report mismatches.

### Manager: updating a running worker in place

Use an in-place model or effort change when the worker is on the wrong tier for its contract, repeated failures need a stronger tier, work has become mechanical and a lower tier is safe, or a routing correction is due at a policy boundary. First read the target worker's current provider, model and effort, then validate the requested model and effort IDs against that provider's live catalog. A model or effort the user set directly in the worker's tab is an explicit user choice; leave it alone. Do not let a worker escalate its own model family.

Use the exact Paseo capability documented in [the host procedure](paseo.md#change-a-running-workers-model-or-effort-in-place). Apply changes between turns where possible. Read back the effective model and effort for the same agent before reporting a change. The session, context, Task binding, attribution and owner association stay in place; the assignment continues. Tell the worker what changed and why. Never stop, interrupt or relaunch a worker merely to change its model or effort when an in-place control exists, and never claim a change without an effective readback.

An in-place adjustment continues the existing assignment; it is not the **Explicit continuation in a provider** procedure. Do not invoke provider continuation to work around an absent in-place control. Keep the current setting and disclose the limitation; use the existing continuation procedure only when its own conditions apply, with all checkpoint, preservation and ambiguous-session safeguards intact.

## Both roles: reasoning self-assessment

At the start of a work phase and at meaningful boundaries (new Task, unexpected blocker, repeated unsuccessful attempts, root cause established, transition to mechanical implementation or verification), decide whether the *same model* should use lower or higher reasoning. Do not run a separate classifier or assess after every tool call.

- Low: deterministic, small, clearly scoped actions.
- Medium: ordinary implementation, planning and verification.
- High: ambiguity, difficult root-cause analysis, conflicting constraints, repeated failure without progress.

User speed preference biases toward low/medium when safe; thoroughness biases toward medium/high. Task size alone does not imply high complexity. After escalation, reassess when the hard part is resolved and downgrade. Repeated failure requires a change of investigative strategy; do not endlessly retry at high.

Only change a running session's effort using a verified host-supported capability targeting that session. Resolve valid thinking IDs from the live provider and use the saved `reasoningEffortOrder` to select the next supported adjacent level; apply between turns and read back effective settings. Changing the durable policy is a separate user-level action: do it only when the user asks for a lasting change, then read it back. Do not spawn a replacement session or claim a session switch occurred when no supported self-update is available. If unavailable, continue with the current effort and mention the limitation at the next useful handoff.

Keep routing and reasoning decisions lightweight. Do not override explicit user model, cost, or speed constraints. Avoid logging credentials or full prompts.
