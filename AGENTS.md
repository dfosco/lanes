# Lanes v4

Read the relevant skill in .agents/skills. Prefer authenticated gh for GitHub operations. Use a supported connector when necessary. Never assume write access or switch to browser automation without user direction.

## Plan before execution

Use [Lane Manager](.agents/skills/lane-manager/SKILL.md) for broad work. Produce the same lanes, goals, tasks, dependencies, write boundaries and acceptance checks in both modes. Plan-only stops before dispatch. Authorized delivery continues through delegation, integrated checks and receipts without routine reapproval. Resolve ambiguous scope before launch. Delegate engineering to native [workers](.agents/skills/lane-worker/SKILL.md) and respect host and user capacity. Default to the current branch unless instructed otherwise.

The issue describes intent. Verify actual GitHub sub-issues. Keep breakdowns in plan artifacts and completed work in CR artifacts. Preserve authored text and existing history. Independently [audit](.agents/skills/lane-audit/SKILL.md) delivered results and reconcile corrections. [Curator](.agents/skills/lane-curator/SKILL.md) separates source facts from lessons and policy. [Radar](.agents/skills/lane-radar/SKILL.md) only handles requested intake.

## Develop

Use node src/cli.js from this checkout. Run npm ci, npm run test:all and npm run release:check. Test GitHub writes against fixtures unless explicitly authorized. Keep legacy private data untouched. Never publish a release or change permissions without explicit authority.
