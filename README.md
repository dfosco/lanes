# Lanes

Give your coding agent an outcome. Lanes breaks the work into goals and verifiable tasks, coordinates native workers, and records the result on GitHub.

> **Upgrading from v3?** Lanes 4 retires the local tracker. Read the [upgrade guide](docs/v4-upgrade.md) before switching from the v3 tracker.

## Install the CLI and skills

Run `npm install -g @dfosco/lanes`. Global installs use the bundled Skillshop library and the Skillshop npm API to install the bundled skills in each configured global destination. Claude uses `~/.claude/skills`. Codex, OpenCode and Others share `~/.agents/skills`. Without a Skillshop configuration, Lanes uses only the shared directory. No separate Skillshop CLI is required. Reopen your agent session to discover them. Local dependencies leave user skills alone.

If npm blocks install scripts, run `lanes skills install` to install or repair the skills. The installer updates copies it manages, restores missing files and preserves local edits and symlinks. Review any reported conflicts with older versions before moving them aside and rerunning the command.

Run `lanes upgrade` to install the stable npm release into the same global prefix as the running CLI and refresh its bundled skills, even when npm install scripts are disabled.

## Try it from a checkout

Use Node.js 22 or 24, Git and an authenticated GitHub CLI for GitHub operations. Planning previews and local architecture queries work offline.

```sh
npm ci
npm run test:all
node src/cli.js context query "How do we recover a lost publication?"
node src/cli.js github resume dfosco/lanes 18 --json
```

Open this checkout with an agent that discovers project skills. To try the CLI elsewhere, run `npm pack` and pass the reported tarball filename to `npm install -g`. For another project, install the packaged skills from a clean checkout into an empty skills directory using `npx skillshop@4.1.0 install-user . --to /absolute/path/to/project/.agents/skills`. Review existing skills before replacing anything.

## Ask for a change

`/lanes` is an alias for `/lane-manager`. Both follow the same planning and delegation rules.

> $lanes Support interrupted GitHub writes. Preserve the user's plan and prevent duplicates. Show me the breakdown first.

The manager identifies goals, boundaries, dependencies and verification. It can start the reader and writer independently after agreeing on the response shape. A real integration check needs both. The validation mode stops before dispatch.

> $lane-manager Continue with the agreed plan. Delegate implementation and verify the integrated result.

The manager reads the current plan and checks native worker ownership before assigning work. When a worker finishes, its slot can go to the next eligible task. A separate reviewer checks the implementation against the original request. A CR records what changed, why, and what was verified.

> $lanes-stack Implement the reader and writer in one PR stack. Keep the issue current as I send changes.

In [Lanes Stack](.agents/skills/lanes-stack/SKILL.md), one agent interleaves planning, documentation and implementation. It queues every input immediately and records requests in the relevant issues at the first safe break. If publication needs approval, it retains the pending drafts. Each PR after the first targets the preceding branch.

## Find the work

| GitHub surface | Purpose |
| --- | --- |
| Issue | Original intent, constraints and exclusions |
| Native sub-issue | Lane under an initiative, or independently tracked goal under a lane |
| Plan artifact | Goals, task checklist, prerequisites and verification approach |
| Generic CR artifact | Implementation receipt on the issue or delivering PR |
| PR and checks | Diff, review and verification evidence |
| Optional HTML artifact | Source-linked architecture view |

Use [the v4 initiative](https://github.com/dfosco/lanes/issues/18) and its [architecture plan](https://github.com/dfosco/lanes/issues/18/artifacts/2) as examples. Read amendments before resuming. Keep tasks in the plan unless separate ownership or discussion warrants another issue.

## Interfaces

- [Planning](docs/v4-planning.md) covers offline preview and verified publication.
- [Delegated delivery](docs/v4-stream.md) describes the native host interface and its limits.
- [Audit and receipts](docs/v4-audit.md) covers evidence and independent review.
- [Architecture and Curator](docs/v4-context.md) explains source discovery and contextual lessons.
- [Upgrading](docs/v4-upgrade.md) covers v3 data and rollback.

Run `lanes --help` for operations. Provide JSON on stdin or with `--input FILE`. Use `--json` for machine output. Mutations require explicit `--apply`. The CLI cannot grant authorization or launch a native agent session on its own.

MIT. See [LICENSE](LICENSE).
