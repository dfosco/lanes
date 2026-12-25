# Source context and Curator

Use a Git checkout. Run these commands from any directory inside it.

```sh
lanes context query 'how are receipts verified'
lanes context map githubCommand
lanes context source src/v4/github.js --limit 2
lanes context map --diff HEAD
lanes context drift HEAD --json
```

Discovery ranks declaration names, repository-relative paths and adjacent comments. Follow direct imports and incoming references to move across modules. A path can have many independent matches. Source results include the first 15 lines from a match (up to 2,000 characters), candidate test imports and GitHub history links. Read the actual source before making decisions. Narrow a query or raise the result limit from 8 to at most 30.

Write useful prose where developers work. Tags are optional.

```ts
/** Read back a published plan before releasing a worker.
 * @invariant Failed verification blocks dispatch.
 * @history https://github.com/dfosco/lanes/issues/20
 */
declare function verifyPlan(reference: string): Promise<void>
```

Use ordinary Markdown under `.agents/knowledge/` for contextual opinions. A local lesson can cite source paths and CR URLs. Drift includes changed paths and line churn against the given commit, untracked files, affected importers and referenced lessons. To relate recent GitHub receipts to a review, supply JSON on stdin or with `--input FILE`.

```json
{"receipts":[{"html_url":"https://github.com/example/app/issues/5/artifacts/1","body":"Revised src/session.ts after a failed reconnect."}]}
```

The reviewer decides whether evidence contradicts a lesson or annotation. Retrieval changes no files. The Curator skill documents scoped edits, interviews and consolidation.

## Share a view

From a clean checkout, generate a static expandable HTML view with source links pinned to HEAD. Inspect the output and check the destination before any authorized publication. The command below previews the payload only.

```sh
lanes context html githubCommand --repo dfosco/lanes --json | lanes github publish dfosco/lanes 23
```

Keep sensitive comments and opinions out of shared maps. HTML is an optional presentation of selected context. It has no authority over the plan.

## Extraction limits and comparison

The in-memory index rebuilds from tracked and nonignored untracked source on each invocation. This trades startup cost for predictable handling of moves, deletes and dirty edits. It skips symlinks, files larger than 1 MiB, common output, dependency and legacy state directories. Top-level JS/TS, Python, Go and Rust declarations use lexical matching. Comments and first-line Python docstrings are authored claims. Relative JS/TS imports resolve by common filenames. Computed targets, external packages and aliases can remain unresolved. Multiline declarations, strings and generated code may produce missing or spurious matches. Use language tooling to confirm call targets.

For the initial comparison, run SigMap 8.89.0 in a disposable checkout. The MIT package contains 4,357,993 unpacked bytes and no runtime dependencies. The fixture used Lanes v3.5.2 `src/commands/sync.js`, a Python helper with a docstring and two TypeScript modules with a relative import, dynamic import and tagged declaration.

With explicit source roots, SigMap reported 13 symbols across four files. Its signature index retained Python and TypeScript descriptions and reflected a rename after regeneration. That index omitted the fixture’s invariant, history link and dynamic dependency. Its default generation also wrote Copilot instructions. The v4 read path keeps direct location links, compact signatures and ranked retrieval in process. No generated instructions or installation step are required. The narrow query for `runSyncCommand` returned under 512 bytes of compact JSON versus 9,907 bytes for the original module. This comparison measures selected output, not completeness or runtime performance.
