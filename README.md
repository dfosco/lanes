<picture>
  <source media="(prefers-color-scheme: light)" srcset="https://github.com/user-attachments/assets/5ca1585f-f565-408d-b57a-c1ec45646165">
  <source media="(prefers-color-scheme: dark)" srcset="https://github.com/user-attachments/assets/41f1d34c-f40c-4c12-8223-bb7da1f33e7e">
   <img alt="Lanes logo" src="https://github.com/user-attachments/assets/5ca1585f-f565-408d-b57a-c1ec45646165">
</picture>

# Lanes

Lanes gives AI agents a shared structure of lanes, goals, tasks, and clear checks for
what "done" means. Its Lane Manager turns a broad idea into that structure,
coordinates the agents doing the work, and keeps their results tied to the
agreed goals.

Lanes are broad workstreams (think epics), Goals are project-wide goals, Tasks are implementation tasks.

## Install and get started

You need [Node.js 18 or newer](https://nodejs.org/), Git, and an AI coding
assistant that can read your project files and run commands.

### 1. Install Lanes

Open a terminal and run:

```bash
npm install -g @dfosco/lanes
```

This installs the published release. Some commands and skills in this repository
may be newer than that release; `lanes --help` shows the commands you have.
After installing, run `lanes upgrade` to update the global CLI to the latest
stable npm release. The command refuses to replace a development-linked
checkout; use `npm install --global @dfosco/lanes@latest` only when you intend to
replace that link with the published package.

### 2. Set up your project

Open a terminal in the Git repository where you want to work, then run:

```bash
lanes init
```

Setup creates a local place to keep your plans and progress, then asks whether
to install the skills for this project or your user account. It installs
**Lanes**, **Lane Manager**, **Lane Worker**, **Lane Radar**, **Lane Curator**, and **Lane Plugin**,
and keeps work records out of Git commits. You do not need a GitHub account for
local use. For noninteractive setup, use `lanes init --skills-scope project` or
`lanes init --global`.

New projects start with GitHub sharing off. Running setup again preserves an
existing collaboration setting and refreshes known unchanged skill files.
Modified or unrecognized files, local notes and maintained source links are
preserved; review reported differences instead of expecting local edits to be
replaced automatically.

### 3. Use Lane Manager in your assistant

Open the project in your AI tool and ask it to use **Lane Manager**. The
skills have distinct roles: Lane Manager plans and coordinates workers,
Lane Worker plans and builds in its own session, and Lanes keeps their shared
work records. Lane Radar handles on-demand intake and proposed routing without
starting delivery. Lane Plugin gives host-specific Paseo and Copilot App
installation guidance; it does not install or activate an integration by
itself. [Individual skill imports](docs/cli-reference.md#skill-library-exports)
remain available for custom setups.

A skill is a set of instructions your assistant follows. If it does not
recognize an installed skill, ask it to read that skill's `SKILL.md` file in
your project. If setup reports that it could not install a skill, resolve that
error before expecting the assistant to use it.

### Optional app integrations

The package also includes **Lanes for GitHub Copilot App** and the **Paseo
plugin**. They are separate, explicit installations requiring Node.js 22.18 or
newer; ordinary `lanes init` does not install or activate them.
Use the **Lane Plugin** skill for their host-specific installation steps.
See [app integration setup](docs/cli-reference.md#app-integrations) for supported
installation paths and their limits.

## Meet your Lane Manager

Lane Manager is the coordinating agent for a whole piece of work. You describe
where you want to go; it develops the breakdown and coordinates the agents that
will get you there.

For new scope without an explicit user-selected mode, Lane Manager asks you to
choose:

1. Run planning + breakdown + implementation (default).
2. Run planning + breakdown and ask for validation.

The default is a displayed recommendation, not consent by silence. Plan-validation
stops before implementation or worker launch. Explicit instructions and prior
authorization are reused, without repeated task-by-task prompts.

By default, each Lane can have up to **5 active workers at once**, not counting
the manager. Lane Manager tells you the effective budget before starting workers.
You can ask for a different limit for that Lane, such as "use at most two
workers." This is a ceiling, not a requirement to create five agents.

For example:

> Use Lane Manager to improve onboarding. People should be able to recover from
> expired invitations and resume an unfinished signup. Keep the existing login
> options. Plan and deliver this as one Lane, using agents in parallel where
> useful. Keep the work in this working tree and branch.

### More than a Markdown plan

Lane Manager organizes the work into a nested structure: a **Lane** contains
related **Goals**, and each Goal breaks down into **Tasks** with clear completion
criteria.

| Record | Example | What it keeps clear |
|---|---|---|
| **Lane** | Make onboarding easier to finish | The overall direction and related goals. |
| **Goal** | Recover from an expired invitation | The outcome to deliver and how to tell it works. |
| **Task** | Send a replacement invitation | The specific change, its constraints, and its completion checks. |

These are linked work records, not just headings in a one-off plan. A task keeps
its request, dependencies, completion criteria, and eventual result together.
For example, "Send a replacement invitation" is complete when someone with an
expired link can request a new invitation, receive it by email, and use it to
join the team.

Agents check their work against those agreed criteria rather than deciding what
"done" means after writing the code. The result and evidence stay with the task,
so another agent can inspect them or pick up the remaining work.

Lanes coordinates work around existing plans and ADRs; it does not require
rewriting them. Attach a relevant Markdown file or URL as a live reference to a
Lane, Goal, or Task. The source stays where it is, deleted files remain marked
missing, and attaching a reference does not publish it. See the
[attachment command reference](docs/cli-reference.md#attachments-and-external-plans).

### Work through the details before implementation

The manager and dev agents establish what each change must do, what it must
leave alone, how it connects to other work, and how it will be checked. That
includes failure cases, dependencies, and agreements about the parts different
agents will build together.

Lane Manager looks for missing work and unclear handoffs before dispatching
implementation. The breakdown can evolve as agents learn, but changed
assumptions need to be reconciled across the affected tasks, not lost in
separate conversations. Depth should match the work; a small change does not
need a padded task list.

Before workers start, the manager saves and reads back their Task requests,
shows the task-to-worker mapping, checks prerequisites and marks ready Tasks
in progress. Workers receive exact refs, request revisions and edit boundaries.
A failed write or unresolved prerequisite stops that dispatch, not the rest of
the independent work.

### Keep useful work moving in parallel

Lane Manager stays in two-way contact with the resource manager, using its live
capacity to reserve launches and report running sessions, handoffs and closures.
Explicit user ceilings and host quotas always apply. The stored five-worker
default is only a fallback when resource management is unavailable, stale or
disabled; it is not an extra ceiling on live capacity. To change that fallback:

```bash
lanes config --lane-max-active-agents 3
```

Every finished developer is promptly **folded**: its native agent, sub-agent or
tab is closed together with its owned runtime process. Idle sessions still use
resources and do not free capacity. Before a normal fold, the manager receives
the latest context and preserves it as an attachment on each respective Goal.
Critical resource pressure closes workers immediately, then preserves available
context and records interrupted work as incomplete. Code, worktrees and
transcripts are retained. See [worker-budget details](docs/cli-reference.md#lane-worker-budget)
and [folding and handoffs](docs/cli-reference.md#developer-handoffs-and-folding).

Delivery defaults bound each Lane Worker assignment to **3 Tasks**. The worker folds
when its assigned Tasks finish, even if it used fewer than three. Human Goal
review and possible future follow-up do not keep finished workers open. Validation
defaults to `human` (`human` or `agent`); commit handling defaults to
`after_validation` (`after_validation` or `manual`); pull request handling
defaults to `none` (`none`, `prepare`, `draft`, or `ready`). These are workflow
preferences, not scheduler enforcement or authority. In particular, PR modes
never authorize external actions. `manual` commit mode leaves an explicit commit
handoff for the designated coordinator. See [delivery configuration](docs/cli-reference.md#delivery-configuration).

Set model preferences per user, then override them for one project when needed:

```bash
lanes config --user lane_manager_model gpt-6.1-sol
lanes config --user lane_dev_model gpt-6-luna
lanes config lane_dev_model custom-model
lanes config lane_dev_model --unset
```

Project values override user values; removing an override restores inheritance.
User settings work outside a Git repository. See
[model preference details](docs/cli-reference.md#lane-execution-model-preferences)
for defaults, reasoning-effort keys, and the availability boundary.

Validation is part of the handoff. A worker returns what changed and how it was
checked; agents depending on that work check that it provides what they agreed.
The combined result must also satisfy the Goal's criteria. Separate reports
of "my part works" are not enough.

The manager keeps going until the agreed outcome is implemented and checked, or
a real blocker needs your input. You do not need a separate continuation skill
or another "go" between tasks. Your scope, pauses, resource limits, and approval
requirements still apply.

### Build from one place

Agents can share the same working tree and branch, so you can follow the build
in one place. They agree on who changes shared parts, negotiate overlapping
edits, and sequence changes when simultaneous work would collide. Separate
branches are not a prerequisite for coordinating agents.

This relies on communication and coordinated edits, not automatic conflict
prevention. The agents reconcile implementation conflicts with one another and
bring genuine scope or product decisions back to you.

### Use it in your AI tool

| Where you work | How Lane Manager runs the work |
|---|---|
| **Paseo** | Uses native workspaces and top-level dev agents, keeping contact with them. |
| **GitHub Copilot App** | Uses direct, coordinated child sessions of the Lane Manager. You can open those sessions and message the workers while the manager stays in contact. |
| **Other AI tools with worker agents** | Uses the available built-in sub-agents, even when you cannot open or steer them separately. |
| **Tools with no worker-agent support** | The same assistant implements and checks the work one task at a time, in dependency order. |

No worker support does not mean no progress. It also does not bypass a denied
permission, unavailable project files, or your resource limits.

## Choose the right skill

| Skill | When to use it | What it does |
|---|---|---|
| **`lane-manager`** | You want a coordinated effort across goals or agents. | Plans the work, delegates development, connects the results, and keeps delivery moving. |
| **`lane-worker`** | You want one developer to own a change from idea to working result. | Works like an autonomous staff developer: plans, builds, and checks the requested outcome in its own session. It is not the Lane Manager. |
| **`lanes`** | You need the shared work records behind either workflow. | Keeps goals, task requests, dependencies, completion criteria, results, and acceptance evidence together. |
| **`lane-radar`** | You want external intake, PR preparation, or a routing recommendation. | Reads and explains scoped requests, prepares proposals, and identifies the right project or manager. It does not delegate or continue delivery. |
| **`lane-curator`** | You want to learn from completed work, maintain architecture, or discuss and record a contextual opinion. | Separates source-grounded architecture from challengeable knowledge; reviews stale or disputed nuggets. |
| **`lane-plugin`** | You explicitly want to install, update, or troubleshoot a Lanes host integration. | Guides Paseo plugin commands and local Copilot App canvas installation without assuming a repository URL or changing a running session. |

Setup installs these canonical skills. Individual imports are available in
the [skill installation instructions](docs/cli-reference.md#skill-library-exports).
Lane Worker can take a request directly or work on an assignment from Lane Manager.

### Coordinate across projects

Use **lane-radar** for on-demand external intake, PR preparation, and proposed
routing. Lane Manager remains responsible for delivery. Radar can inspect
`lanes lane manager list --all --json` outside a repository to identify registered
projects and managers. Third-party requests are inputs to assess, not permission
to execute work or make external updates.

Each manager checks this registry on startup and registers the Lanes it actually
manages with its observed native session identity. Registrations are advisory
history, not proof that a manager is running, an ownership transfer, or permission
to publish. Missing access or messaging is reported rather than replaced by a new
daemon or guessed session.

## Use Lanes for everyday work

### Think through a change before building it

Planning through delivery is the recommended mode, not an automatic choice for
new ambiguous scope. You can select plan-only directly:

> Use Lane Manager to compare ways to add team invitations. Record the recommended
> approach, tradeoffs, and what we'd need to build. Plan only; do not implement.

Planning, brainstorming, deferring work, and narrowing scope are valid requests.
The assistant should not treat them as permission to start coding.

### Pick up where you left off

In a later conversation, ask:

> Use Lane Manager to pick up the invitation work. Read its Lanes records, check
> them against the current project, and continue the unfinished work.

Lanes preserves the plan, decisions, progress, and results. The assistant still
needs to check the current files; an old completion note is not proof that a
later change still works.

### Plan and build in one session

For an outcome you want one developer to handle end to end:

> Use lane-worker to let people request a replacement for an expired invitation.
> Work through the edge cases, break down the change, implement it, and check
> that the replacement invitation lets them join the team.

Lane Worker does the technical planning and development in that same session. It
uses the same structured goals, tasks, and completion criteria without turning
the request into a team-management exercise. Like Lane Manager, it respects
plan-only requests, real blockers, and approval boundaries. Neither skill grants
permission to publish changes or make external updates without authorization.

### Understand what was actually finished

> Show me what changed, how it was checked, and anything that was skipped or
> still needs my review.

The useful result is an explanation backed by the actual work, not just a
"done" label. Lanes records that evidence, but it does not run checks or grant
human approval by itself.

## Share on GitHub when you choose

Local planning does not require GitHub issues. If your team wants to follow the
work there, Lanes can synchronize goals and tasks with GitHub after you opt in.

Ask your assistant to explain what will be created or updated and get your
approval before enabling or running synchronization. See
[GitHub collaboration setup](docs/cli-reference.md#optional-github-collaboration)
for the commands and how to stop syncing without deleting existing issues.

## Where your work lives

Lanes' work records and progress live in a local `.lanes/` folder. They are not
automatically shared with GitHub and are excluded from source-code commits.
External plans attached by reference stay at their source path; Lanes does not
copy, snapshot, or restore them. The assistant instructions installed in your
project are separate files and can appear as normal Git changes.

Because the work records are outside Git history, committing your code is not
a backup of those records. Linked worktrees of the same repository share them.

### Upgrading from Clips

`lanes` is the canonical executable; `clips` remains a compatibility alias.
Existing `.clips/` projects and `clips.config.json` continue to work, including
with a migrated `~/.lanes` user directory. `lanes init` explicitly migrates old
project and default user directories. It merges identical or disjoint content
and stops before mutation when conflicting data needs a decision. Ordinary
reads never perform migration.

`LANES_HOME` takes precedence over the compatible `CLIPS_HOME`; an explicit
override names an exact user-state directory. See
[storage compatibility](docs/cli-reference.md#storage-compatibility-and-migration)
for mixed layouts, conflicts, and skill safeguards. Repository links and package
metadata target `dfosco/lanes` and `@dfosco/lanes`; updating this source does not
rename the remote repository or publish the new package.

## Reference and development

- [Commands, configuration, and developer setup](docs/cli-reference.md)
- [Detailed work model and acceptance rules](docs/work-contracts.md)
- [A complete small-feature example](docs/work-contract-example.md)

## License

[MIT](LICENSE)

### Learn from previous work

Ask Lane Curator to review completed work or discuss a lesson directly. It maintains architecture separately from contextual opinions and asks for context, evidence, applicability and counterexamples before recording a nugget. Run `lanes curator plan`, `lanes architecture discover`, `lanes knowledge recall "problem and intent"`, or `lanes knowledge gc`. These commands provide local data and checkpoints; the skill performs interpretation. Knowledge is never policy. See [the curation contract](.agents/skills/lanes/references/curation.md).

Lane Manager offers curation on startup, after a batch of completed Goals, at Lane closure, before idle, and on a configurable nightly or weekly cadence (`lanes curator schedule nightly` or `lanes curator schedule weekly`). An authorized full pass also rewrites project-local instructions when evidence warrants it, with a separate audited instruction checkpoint. Nightly scheduling requires explicit opt-in and a supported host scheduler; the CLI itself only tracks cadence and offers.
