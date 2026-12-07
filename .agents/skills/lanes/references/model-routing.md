# Model routing and reasoning policy

This reference defines two independent decisions. Model routing is owned by Lane Manager when assigning a dev. Reasoning self-assessment is owned by each active agent for its own session. Neither decision changes authorization, task ownership, or acceptance rules.

## Manager: initial model routing

Before launching an authorized Lane Worker, assess the bounded work contract, not just its title. Consider uncertainty, coupling, known dependencies, user speed/cost preference, available models and supported host capabilities. Choose the least costly capable model; do not infer capability from a model name alone.

For Paseo launches through the Lanes plugin, let the plugin apply the durable `model_routing_policy`. A plain start infers `lane-manager` for a Lane and `lane-dev` for a Goal or Task; it submits the role to the plugin's ranked route resolver, which checks provider readiness and quota, then applies each ranked model's saved `modelEffort`. If a built-in Lane role has no qualified model order, its saved provider order and provider-scoped role defaults determine the fallback. Do not translate a saved preference into a manual `--provider` override. Inspect the dry-run resolution and native launch readback to confirm the selected provider/model and effort.

For other launch surfaces, or when deliberately selecting an exact model, read the durable `model_routing_policy` (`lanes config --user model_routing_policy`) and resolve provider-scoped role defaults using the actual provider ID, for example `lanes config --user --provider codex lane_dev_model`. The saved provider order is the eligible fallback order; the role's qualified model order overrides that provider's default when present. A `modelEffort` value saved for that ranked entry is the effort to launch it with, when the model still offers it; otherwise fall back to the provider/role default effort. The JSON `reasoningEffortOrder` is the user's persistent low-to-high ordering for supported effort IDs. A direct user request to change this policy is durable: update the user config via the Lanes CLI and read it back. Do not turn that request into a temporary session-only override. Project-specific values still take precedence for that project.

The user-scoped command prints the discrete, validated Routing JSON consumed by the Paseo plugin. The plugin reads and saves this same object through `lanes config --user model_routing_policy`; provider-scoped role defaults remain separate keys in the same user config and are preserved when Routing changes.

At safe work boundaries (before dispatch, when beginning a new Task, or when ending a turn), refresh the saved policy and reconcile the live manager and dev model/effort against it. Correct the next eligible choice promptly. A running session may be updated in place only through a supported API for that exact host and agent, after validating current provider options and reading the setting back. On a Paseo host with the Lanes MCP tools, the exact controls are `update_agent` with `{ agentId, settings: { model, thinkingOptionId } }` and `get_agent_status` for the readback; the public Paseo CLI offers the thinking-only fallback `paseo agent update --thinking <id>` (it has no model flag). The checked-in Paseo plugin pins `@getpaseo/client` 0.11.2. The pinned package's exported `DaemonClient` class already exposes public `setAgentModel(agentId, modelId)` and `setAgentThinkingOption(agentId, thinkingOptionId)` methods (`client/dist/daemon-client.d.ts`), but the plugin consumes only the `PaseoApi`/`PaseoAgentHandle` surface (`client/dist/index.d.ts`), which exposes no model or reasoning-setting mutation. The plugin must not reach around that API boundary by constructing a raw `DaemonClient`; keep the current setting and disclose the limitation unless a supported host API such as `update_agent` is actually available, and never assume a runtime update occurred without a readback.

The checked-in Paseo plugin pins `@getpaseo/client` 0.11.2: `agent.send` accepts only `activeTurnBehavior: "interrupt" | "steer"`, and the SDK documents the omitted option as interrupting — the `SendMessageOptions.activeTurnBehavior` doc comment (`client/dist/daemon-client.d.ts`) reads "What happens when the agent is mid-turn. The daemon interrupts the turn when omitted." Send a routine notice to an idle session with a plain `send(text)`; pass `"steer"` to join a turn the session already restarted instead of killing it. A newer SDK or host tool may expose a queued behavior; use it only where actually available, otherwise disclose the limitation. An interrupt stops a turn but does not prove outstanding writes have settled. Never use an interrupt as a substitute for a checkpoint, quiescence readback, or verified continuation.

Suggested starting tiers (override with configured preferences and actual host options):
- Routine and well specified: Luna 6, low reasoning.
- Normal implementation: Luna 6, medium.
- Complex implementation or uncertain debugging: Luna 6, high.
- Architecture-heavy work requiring stronger planning: Sol 6.1, medium or high.

These are recommendations, not a hard-coded allowlist. Discover supported provider/model/reasoning IDs. The manager selects the initial dev model; the dev does not independently escalate to another model family. If a model change is needed during execution, request a new manager routing decision. Record the chosen model and reason in the handoff, not as a new mandatory Lanes record type. Read back the effective launch configuration; report mismatches.

## Both roles: reasoning self-assessment

At the start of a work phase and at meaningful boundaries (new Task, unexpected blocker, repeated unsuccessful attempts, root cause established, transition to mechanical implementation or verification), decide whether the *same model* should use lower or higher reasoning. Do not run a separate classifier or assess after every tool call.

- Low: deterministic, small, clearly scoped actions.
- Medium: ordinary implementation, planning and verification.
- High: ambiguity, difficult root-cause analysis, conflicting constraints, repeated failure without progress.

User speed preference biases toward low/medium when safe; thoroughness biases toward medium/high. Task size alone does not imply high complexity. After escalation, reassess when the hard part is resolved and downgrade. Repeated failure requires a change of investigative strategy; do not endlessly retry at high.

Only change a running session's effort using a verified host-supported capability targeting that session. Resolve valid thinking IDs from the live provider and use the saved `reasoningEffortOrder` to select the next supported adjacent level; apply between turns and read back effective settings. Changing the durable policy is a separate user-level action: do it only when the user asks for a lasting change, then read it back. Do not spawn a replacement session or claim a session switch occurred when no supported self-update is available. If unavailable, continue with the current effort and mention the limitation at the next useful handoff.

Keep routing and reasoning decisions lightweight. Do not override explicit user model, cost, or speed constraints. Avoid logging credentials or full prompts.
