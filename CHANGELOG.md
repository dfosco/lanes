# Lanes

## 4.2.0

- Make `/lanes` an alias for `/lane-manager` and add `/lanes-stack` for single-session delivery with queued issue updates.

## 4.1.2

- Lane Manager owns the project’s development preview during implementation. It starts or reuses the preview, verifies the route, shares the URL, and keeps it current across worker handoffs.

## 4.1.1

- Lane Manager starts Codex workers with fresh context by default, scopes resume reads to the next decision, and keeps steering and evidence handoffs concise.

## 4.1.0

- Run `lanes upgrade` to install the stable npm release into the running CLI’s global prefix and refresh the bundled skills, even when npm install scripts are disabled.
- Lane Manager assigns code discovery and implementation to visible, steerable workers. It prefers a lighter model when the task and routing policy allow it.

## 4.0.0

Lanes 4 uses GitHub issues and sub-issues to track work. Agents can publish plans, resume work from GitHub and attach reviewed change receipts to the delivering pull request or originating issue.

### Upgrading from 3.x

**Breaking change.** The local tracker, `clips` alias, plugin dashboards and provider-specific orchestration are retired. Lanes 4 leaves existing private stores untouched and does not migrate them automatically. Keep a copy of your v3 checkout and stores. Read the [upgrade guide](https://github.com/dfosco/lanes/blob/v4.0.0/docs/v4-upgrade.md) before switching.

### Delivery and installation

- Preview a plan locally and identify tasks that can run together with your agent host’s native workers. (`1214b9c`, `8990fcb`)
- Audit a commit range against requirements and verification evidence before publishing a receipt. (`e4d6273`)
- Query source annotations and Markdown lessons directly from a checkout. (`3e78ef6`)
- Install with `npm install -g @dfosco/lanes`. Global installs set up six skills in configured Skillshop destinations and preserve local edits. (`0bd81fb`)

## 4.0.0-beta.3

- Install and repair skills in each configured global Skillshop destination, including Claude. Keep local edits separate in each destination.

## 4.0.0-beta.2

- Use Skillshop 4.1.0 to install and repair all six user skills. Migrate unchanged beta.1 copies and preserve local edits and skills owned by other packages.

## 4.0.0-beta.1

- Install six user skills on global npm installation. Run `lanes skills install` to repair missing files.

## 4.0.0-beta.0

- Plan and break down work in both validation and delegated delivery modes.
- Use GitHub issues, native hierarchy, versioned plans and reviewed change receipts.
- Query source annotations and contextual lessons directly from a checkout.
- Breaking change. The local tracker, Clips alias, plugin boards and provider-specific orchestration are retired. Existing private records remain untouched. See docs/v4-upgrade.md before switching.

## 3.5.2

- Bind externally created GitHub issues to Lanes records after verifying the
  repository, GitHub-assigned issue identity, unique canonical marker, and local
  revision. Later sync updates the bound issue instead of creating a duplicate.

## 3.5.1

- Add provider and effort routing for Lane Managers, with supported in-place updates and fallback behavior.
- Add a 25% context-use reminder for Lane Managers and workers. Require Paseo workers to use visible top-level tabs and clarify dispatch and folding guardrails.
- Keep Lane Manager guidance within host skill-size limits.
- Support fresh weekly-only Codex quota reports when no five-hour window is reported. Prefer five-hour data otherwise and fail closed for stale, failed, malformed, or ambiguous quota windows.

## 3.5.0

- Turn off the resource manager per Paseo host. Disabling it stops monitoring,
  pressure notices, and live worker reservations. Lane Managers ignore resource
  manager instructions and use the configured worker limit.
- Check whether the installed Paseo host has resource management enabled with
  the new `resource-status` command.
- Require native Paseo workspace tabs when dispatching Lane workers.

## 3.4.0

- Lane Manager proactively offers curation at startup, completed-Goal batches, Lane closure, idle and nightly boundaries, with persistent offer decisions and duplicate suppression.
- Configure nightly or weekly review with `lanes curator schedule`, including local day/hour/time zone; support missed-window checks without claiming an autonomous scheduler exists.
- Curator rewrites scoped project instructions in authorized full passes; maintain a separate instruction worklist and audit receipts tied to actual Git changes, evidence and validation.
- Preserve user authority, distinguish opinions from policy, and keep portable skills within host size limits.

## 3.3.1

- First published Curator release: context-first knowledge, separate architecture discovery, user interviews, critique, weighted churn freshness and incremental GC.
- Keep Lane Manager launch guidance below the host skill-size limit by moving detailed curation guidance into the shared reference. Add a regression check for the limit.
- Supersede the unpublished 3.3.0 release candidate without moving its tag.

## 3.3.0

- Add Lane Curator for independent factual architecture discovery and contextual knowledge curation, including direct user interviews.
- Add local revisioned knowledge journals, context-weighted recall, evidence-backed critique and revalidation, and non-destructive archival.
- Compute freshness from temporal decay and normalized local/global gross Git churn; surface stale, expired, unknown and challenged opinions for review.
- Strengthen intent and behavior guidance and expose independent incremental curation checkpoints.

## 3.2.0

- Improve Paseo Lane worker routing, provider-quota handling, and provider-aware
  continuation.
- Rename Lane Dev to Lane Worker and refine worker lifecycle and delivery
  guidance.
- Add steer-by-default guidance for Lane Managers and workers, including Paseo
  launch prompts and fallback behavior for providers that cannot steer mid-turn.

## 3.1.0

- Check Paseo's provider quotas before starting workers, try configured
  fallbacks in order, and leave work pending if none has verified headroom.
  OpenCode GLM workers use the GLM Coding Plan report.
- Store model routing policy in a dedicated user JSON file, while keeping
  existing configuration readable.
- Continue a Lane Manager in the same workspace on an eligible provider
  using the saved routing policy and a checkpoint.

## 3.0.2

- Keep Paseo manager and worker titles aligned with task transitions.
- Route Paseo starts through saved role policy, including Lane Dev worker
  launches, and deliver Lane Manager and worker guidance across launch paths.
- Clarify Lane Task context ownership and add focused SigMap guidance to Lane
  roles.
- Polish the workspace manager panel.

## 3.0.1

- Resolve the Paseo CLI from desktop daemon environments with a reduced `PATH`.
- Allow planner replacement when the previous planner has been archived.
- Keep session creation available when automatic planner guidance is missing.
- Wait for npm to expose a newly published release before verifying it.

## 3.0.0

### Breaking configuration changes

- Consolidate role model and reasoning choices into Model Routing. Remove the
  separate Lane Manager and Lane Dev settings pages and retire per-role
  candidate, quota and metered controls. Existing provider defaults remain
  compatibility fallbacks; existing role guidance and saved identities remain
  readable without automatic user-store migration.

### Roles and workspaces

- Classify agent responsibilities as planner or worker. Lane Manager is the
  built-in planner; Lane Dev and UX Engineer are workers. UX Engineer retains
  the existing `design-engineer` role ID and routing preferences.
- Teach portable skills to interpret planner and worker requests without
  changing explicit delivery mode, scope or approval requirements.
- Add composable role guidance and skills, custom role types, and independent
  model and effort rankings for each role.
- Add workspace Lanes activation, planner assignment and continuation controls.
  The per-agent workspace planner checkbox reflects the workspace's single
  planner assignment and transfers it when another agent is checked.
- Activate an existing session's Lane Manager skill with a short slash command
  instead of inserting the full skill text into the visible conversation.

### Routing and delivery

- Persist provider-aware model defaults, ordered routing policy and warning and
  handoff thresholds through supported CLI and plugin settings interfaces.
- Use fresh host usage reports for automatic routing. Unknown or stale quota
  data is explicit; active-session continuation retains checkpoint and
  quiescence requirements. No background usage monitor is implied.
- Add searchable model choices, draggable priority rows, per-model effort and
  inline role permission and provider options with compact settings layouts.
- Allow verified Goals to close labeled `not-reviewed`. Review can happen at
  Lane level or manually later; closure does not manufacture human approval.

### Publishing

- Publish from GitHub Actions using npm OIDC trusted publishing and provenance.
  Tag and manual-dispatch releases share a validated, retry-safe workflow.

## 2.2.0

### Resource management and developer folding

- Add a host resource manager to the Paseo plugin with available-memory and CPU
  measurements, configurable sustained warning/critical/recovery thresholds,
  deduplicated manager notices and a Resources settings panel.
- Keep a two-way channel with observed Lane Managers. Managers can watch current
  capacity, reserve shared host headroom, report native launches and release
  unused reservations. Reservations expire, avoid double grants across managers,
  and become invalid when measurements or associations are stale or unsafe.
- Use measured resource capacity when the resource manager is available.
  `lane_max_active_agents` remains a configurable fallback (default five) only
  when the resource manager is unavailable, stale or disabled. Explicit user
  ceilings and native harness quotas still apply, including in the cloud.
- Add `lanes handoff record` to persist developer context as an immutable Markdown
  attachment on the corresponding Goal. Task references attach to their parent
  Goal; namespaces, worktrees, exact retries and failed writes are preserved.
- Add Paseo `resources`, `handoff` and `fold` commands. Normal folds require the
  manager to acknowledge the latest attached context and wait for the dev's
  checkpoint. Native activity, reassignment and pending context writes invalidate
  stale handoffs. Critical pressure closes the dev immediately, then records
  available context as an explicitly incomplete emergency handoff.
- Define folding consistently across all harnesses: close the native agent or
  sub-agent, its tab and its owned runtime process. Paseo uses archive plus native
  readback; stop, detach, idle status and Task closure do not release capacity.
- Always fold finished developers promptly after their normal handoff, even while
  human Goal review is pending. Preserve worktrees, source, transcripts and work
  records; interrupted work does not become accepted completion.
- Document explicit provider-specific continuation handoffs for managed Lane Dev
  sessions across Codex, Claude and OpenCode, including checkpointing, quiescence,
  capacity and recovery.
- Retain archived-but-still-live Paseo runtimes when provider shutdown fails so
  they stay visible, counted and retryable. Critical instructions can reach busy
  managers without waiting for an idle turn.

### Packaging

- Prepare `@dfosco/lanes` 2.2.0 and the bundled private Paseo plugin 0.2.0.
- Repair the plugin dependency lockfile for reproducible `npm ci` installations.
- Refresh packaged Lane Manager, Lane Dev and Lanes skills and release guidance.

## 2.0.0

Plan, coordinate and verify work through linked Lanes, Goals and Tasks. Lane
Manager owns continued delivery across agents, while Clips Dev plans and builds
an outcome in its own session. This major version removes the legacy local web
board; the CLI and work records remain.

### Breaking changes

- Remove `clips web`, its server, UI, packaged assets and frontend build commands.
  Use `clips view`, `clips goal`, `clips lane` and `clips task` to inspect and
  manage the retained work records. Existing records are not deleted or migrated.
- Rename the Loopz skill to `clips-dev`, including its directory and invocation.
  The `skill:loopz` import remains a compatibility alias for `skill:clips-dev`;
  it does not install a second skill. Existing installed copies are not
  automatically refreshed.

### Features

- Ship `lane-manager` for comprehensive planning, task breakdown, delegated
  development and continued delivery, with explicit plan-only and scope controls.
- Ship `clips-dev` as an autonomous staff-developer workflow that plans,
  implements and verifies in its own session. Keep `clips` as the shared
  work-record and acceptance skill.
- Add a default of five concurrently active workers per Lane, excluding its
  manager. Set the project default with `clips config --lane-max-active-agents N`
  and read it with `clips config lane_max_active_agents`. Lane Manager announces
  the effective budget and honors per-Lane user overrides and tighter limits.
- Define host-specific delegation: direct coordinated child sessions in Copilot,
  top-level dev agents in Paseo, native sub-agents on other supported hosts, and
  linear implementation only where delegation is unavailable.
- Add the optional Clips Workspaces Paseo plugin and read-only `clips board --json` interface.
- Include the current Clips Work Copilot canvas with its Primer renderer,
  advisory coordination metadata, exact-current-session sends and checked
  source/build manifest. Ship the complete SDK/installer closure in the package.
- Add `clips init --store-only` for local current-directory initialization without
  skill installation, editor settings, network access or synchronization.
- Ask on every interactive `clips init` whether to install exported Clips skills
  in the project or user account, using Skillshop 2.1.0.
- Accept `clips init --global` as the direct user-scope skill installation option.
- Add persistent system components with responsibility, contract, source references,
  dependencies, named sections, and project-defined metadata.
- Add task scope, component references, ownership, result records, and work
  dependencies. Goals now carry their plan and architectural decisions.
- Give acceptance criteria stable nested IDs and record structured acceptance
  receipts with evidence, artifact identity, and the request that was accepted.
- Add recoverable goal, task, and component revisions, history inspection, and
  JSON views for agents. Preserve prior agreements and acceptance history.
- Support optional named Markdown sections and JSON extensions without requiring
  another artifact type for each project-specific need.

### Changes

- Remove mandatory planning-goal ADRs and building-goal task gates. Existing type
  labels, attached ADRs, and independent CR/ADR records remain supported.
- Replace the separate-task-and-CR workflow with a task that preserves both its
  request and actual result. Administrative closure remains distinct from evidence
  and acceptance.
- Update the Clips skill and repository guidance to avoid repeated confirmations
  for authorized work and to coordinate shared workflow state through one writer
  by default.
- Keep ownership and management metadata advisory without removing authentication,
  acceptance attribution, revision checks or journal protections.
- Lead the README with installation, onboarding and practical Lane Manager use.
  Include the linked technical reference in the npm package.
- Preserve shared goal discovery, installation switching, GitHub synchronization
  and core test coverage while removing web-only dependencies and tooling.
- Ship `npm-shrinkwrap.json` so extracted npm packages retain the installer's
  locked root dependency checks. Both setup and live-skill installation use the
  canonical skills without materializing a duplicate legacy alias.

The worker budget is an agent dispatch policy, not a native process limiter.
Reducing it does not terminate existing workers. GitHub collaboration remains
opt-in, and publication or other external updates still require authorization.

## 1.5.0

Organize related goals into tracks, switch between a local development checkout and a saved npm installation, and return to a single Clips agent skill.

### Features

- Add tracks for grouping goals, reporting progress, and mirroring workstreams to GitHub when collaboration is enabled.
- Add goal dependencies and show track membership and blockers in the CLI and board.
- Add `clips dev` and `clips prod` to switch locally between the development checkout and the saved npm package, refreshing project skills in either mode.

### Changes

- Replace the routed workflow skill pack with the single Clips skill from 1.3.2. Remove the Poteto-derived guidance and extra installed skills.

## 1.4.0-beta.0

Make Clips planning more rigorous while reducing agent ceremony. This beta introduces typed goal outcomes, shared record lifecycles, and a selectively loaded workflow skill pack grounded in evidence and real verification.

### Features

- **Rigorous workflow router**: Route goal framing, decision planning, task breakdown, development, verification, review, and resume work through focused CLI-backed skills with the adapted pstack principles kept inline (`0053934`)
- **Typed goal outcomes**: Separate planning goals that produce ADRs from building goals that deliver tasks and CR-backed changes (`924b16f`)
- **Record lifecycle management**: Manage CR and ADR status and archive transitions through one CLI workflow (`924b16f`)
- **Complete skill installation**: Install and update the router, routed skills, CLI reference, and third-party notice through `clips init` (`0053934`)

### Fixes

- **Dashboard readability**: Improve goal and record presentation in the local board (`d3b1bbe`)
- **Publishing command**: Prevent the explicit npm publish command from recursively invoking itself (`4dc4747`)

### Developer workflow

- Generate observable behavior by default for building goals while planning goals use decision criteria (`d0b4468`)
- Add a repository-local command for running the current Clips CLI during development (`3921ce3`)

## 1.3.0

Improve local web workflows and simplify local-only planning. This release adds npm-packaged web assets, unlinking goals from GitHub, Markdown task checkboxes, reliable project selection, and corrected dark-mode styling.

### Features

- **Packaged web board**: Build and ship the web UI with the npm package so `clips web` works from installed releases (`2899c9e`)
- **Local-only goals**: Unlink goals from GitHub while preserving their local planning state (`696fa1a`)
- **Markdown task lists**: Render task-list items as read-only checkboxes in change records (`7bf89d6`)

### Fixes

- **Theme styling**: Apply semantic theme tokens consistently in dark mode (`7826738`)
- **Project selection**: Keep the project selector visible for single-project boards (`4b4d0c2`)

## 1.2.3

One board for every Clips project. This release adds a global multi-project view with project discovery, filtering, qualified references, and packaged web assets that run outside a repository.

### Features

- **Multi-project board**: Add a global read-only board with project registration, selection, and workspace-qualified goal and task references (`97c1cbb`)

### Chores

- Release version 1.2.3 (`cd35405`)
