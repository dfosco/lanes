# Verify a delivery

The auditor independently reads the original intent, amendments, plan artifact, full diff, reviews and CI. Compare every obligation with observed behavior. Check for scope changes, misunderstood constraints and unsupported claims. Review untracked changes separately. Treat missing checks as unknown.

Use `lanes audit BASE [HEAD] --input evidence.json` for a read-only comparison. With no input it lists the changed paths and gaps. It exits 1 on gaps. The candidate must be a full Git commit. Use a clean checkout. List every promised requirement under `required`. Copy the exact plan Markdown into `planBody` for publication. Example input for a one-file fix follows.

```json
{
  "base": "HEAD~1",
  "candidate": "<full verified HEAD>",
  "plan": "https://github.com/owner/project/issues/7/artifacts/1",
  "planBody": "Prevent duplicate submissions",
  "summary": "Reuse the pending request until completion.",
  "required": ["single submission"],
  "outcomes": [{"requirement":"single submission","status":"delivered","evidence":"Double click sent one request"}],
  "changes": [{"paths":["src/send.js"],"reason":"Guard the pending request"}],
  "checks": [{"name":"Submission test","candidate":"<full verified HEAD>","result":"pass","evidence":"<run URL>"}]
}
```

Add deviations, limitations, review decisions and alternatives where material. Use status `waived` only with evidence and named authority. Record deferred items as unresolved. Keep drafts private until reviewed. A reviewer can return `review` with `by`, `result` equal to `pass` and the audit's `fingerprint` after inspecting that exact evidence. This binds the input to a review statement. It does not authenticate a person, prove CI success or grant merge approval.

Preview with `lanes receipt OWNER/REPO ISSUE --input evidence.json --json`. Supply a distinct `name` for each delivery. Set `pr` to prefer the delivering PR. Only add `--apply` after authorization. Check the returned URL and cross-link. For corrections provide the previous receipt as `expected` and its issue or PR number as `host`. Recheck after a squash. When PR hosting is unavailable, the originating issue can carry the receipt.
