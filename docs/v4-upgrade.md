# Upgrade from v3

Keep an untouched copy of the old checkout and private stores. Check both project and user locations, including overridden LANES_HOME or CLIPS_HOME. Do not copy private history into a public issue. The v4 CLI never initializes, imports, migrates or deletes these stores.

| v3 operation | v4 path |
|---|---|
| init, config and automatic skill setup | Global npm installs include user skills. Run `lanes skills install` to check for conflicts with existing copies. No work database is required. |
| lane, goal, task, track, view, board, label, history, handoff | Read GitHub intent, sub-issues, plan artifacts, comments and receipts via github resume. |
| sync, record, review, attachment | Use github create, attach, get and publish. Use audit and receipt for implementation evidence. |
| component, knowledge and curator checkpoints | Use context and Lane Curator with ordinary source comments and optional Markdown lessons. |
| provider routing, resource manager, plugin dashboards and clips alias | Retired from v4. Retain the v3 installation if these are required. |
| dev, prod and upgrade switches | Select the package version with npm. |

## Bring one plan forward

1. Inspect a copy of the v3 store with the original v3 checkout. Run `node src/cli.js view all` there and inspect the selected goal and tasks. A standalone v3.5.2 installation can also be run with `npx --package=@dfosco/lanes@3.5.2 lanes view all`. Keep historical IDs as optional references.
2. Select the public-safe outcome and checklist. Review the intended destination, visibility and omissions. Reuse an existing GitHub issue when possible. For a new one preview `lanes github create OWNER/REPO` with JSON containing title, body and optional parent. Supply --apply only for authorized publication.
3. Preview the selected plan with `lanes github publish OWNER/REPO ISSUE` and JSON containing type set to plan, name and Markdown body. Check for private details before adding --apply. Verify with `lanes github get OWNER/REPO ISSUE NUMBER --json`.
4. Resume from a clean checkout. Compare original acceptance, decisions and pending work. Repeating an identical publication should reuse the existing artifact. A different plan requires explicit reconciliation. Never convert a closed legacy record into evidence of implementation.

## Roll back

Install `npm install -g @dfosco/lanes@3.5.2`, restore the matching skills from your backup and select the original private store. GitHub artifacts remain on GitHub. No reverse sync occurs. Keep v3 board clients and old automation on the matching version until replaced.

## Skill ownership

Global npm installs and `lanes skills install` use Skillshop 4.1.0. Both read `skillshop.userInstall` from the package and resolve each skill from its packaged manifest. Lanes reads the agent selection in Skillshop’s `config.json` using Skillshop’s state directory. Claude uses `~/.claude/skills`. Codex, OpenCode and Others share `~/.agents/skills`, the default when no configuration exists. Each directory is updated once. Skillshop records ownership in each directory’s `.skillshop-lock`. Changing your selection leaves previously installed copies in unselected directories alone. Lanes adds file hashes there to detect local edits before an upgrade.

On upgrade from beta.1, Lanes checks each old `.lanes-files.json` receipt before handing the skill to Skillshop. Edited files, extra files, symlinks or another owner cause the whole affected skill to be skipped. Back up any customizations and move the conflicting directory aside before retrying. Resolve foreign ownership with the owning package first.
