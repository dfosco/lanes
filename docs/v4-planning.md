# Planning a change

Give the manager the desired outcome. The manager reads the issue, checkout and relevant guidance, identifies exclusions and unresolved choices, then breaks the work down. Use the same coverage for a validation stop and a delivery run. The user does not have to supply JSON.

The following example shows how an agent can render its proposed breakdown. Run the command from a shell. Before the final cutover, use `lanes v4 plan` in place of `lanes plan`.

```sh
lanes plan <<'JSON'
{
  "intent": "Recover interrupted issue artifact publication",
  "mode": "validate",
  "goals": [{
    "title": "Recover a lost response",
    "acceptance": "A second invocation finds exactly one matching artifact",
    "tasks": [
      {"id":"read","title":"Read existing artifacts","paths":["src/read.js"]},
      {"id":"write","title":"Publish and verify the result","paths":["src/write.js"]},
      {"title":"Drop the POST response and verify a fresh reader","dependsOn":["read","write"],"check":"Count artifacts and compare the entire Markdown body"}
    ]
  }]
}
JSON
```

A simple fix can use a task string and inherit the goal check. Use explicit IDs for dependencies. The sequence shows prerequisite depth. Refill slots whenever dependencies permit.

For authorized publication add `repo` (owner/name), `issue` (number) and, for a child, `parent` (number). Add `--apply --json`. A parent link must pass native readback before publishing the child plan. Use `github create` with title, body and optional parent for a new issue. Leave the intent in the issue. Put the plan in its own artifact.

For amendments, first read the complete artifact via `github get OWNER/REPO ISSUE NUMBER --json`. Preserve authored text and checkboxes. Pass that result as `expected` with the revised name, number, type and Markdown body to `github publish`. Review the diff before applying. Preserve free-form human plans in Markdown. Never feed an unrelated or unreviewed document into a wholesale replacement. Delivery requires user authorization and verified readback of that exact plan.
