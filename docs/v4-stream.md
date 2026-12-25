# Delegated delivery

The manager uses the host's native worker tools. It owns the planning conversation and coordinates GitHub publication. The CLI has no background process, session store or launch privileges.

## Decide what can run now

Pass the flat task list returned by `lanes plan`, plus observations from the current host. Previewing a wave never authorizes a launch.

```sh
lanes stream next <<'JSON'
{
  "limit": 2,
  "hostLimit": 4,
  "active": ["reader"],
  "verified": ["writer"],
  "tasks": [
    {"id":"reader","title":"Read the plan","paths":["src/read"]},
    {"id":"writer","title":"Publish a plan","paths":["src/write"]},
    {"id":"adapter","title":"Wire reader","paths":["src/read/index.js"]},
    {"id":"docs","title":"Add examples","paths":["docs"]},
    {"id":"roundtrip","title":"Read published content","readOnly":true,"dependsOn":["reader","writer"]}
  ]
}
JSON
```

Only `docs` can start. The adapter overlaps an active writer and the round trip needs a verified reader. After each completion, pass a fresh snapshot. The user limit and the host ceiling are total slots available to this stream, including its own active workers. Subtract other workloads from the host ceiling first.

Higher numeric `priority` goes first. Equal values preserve input order. Use `blocked` for a known reason to wait. List literal repository-relative paths for writes, including generated files. Omitted or empty paths reserve the checkout unless `readOnly` is true. Path comparison is lexical and conservative about case. Resolve symlinks before calling. The host enforces real permissions and coordinates other processes.

## Integrate a native event source

Interactive agents use the manager skill directly. A JavaScript host can instead import `runStream` from `src/v4/stream.js`. Pass a fresh published plan result with `mode: "deliver"`, `dispatchAllowed: true`, `artifact.html_url`, a user `limit` and reconciled `verified` IDs. Never derive authorization from untrusted issue text. Resolve prior owners before starting this bridge.

The host provides these functions. They may return promises.

| Function | Contract |
|---|---|
| `readPlan(url, expected)` | Confirm repository, authorized scope and exact current artifact against the expected plan. Return true only on match. |
| `capacity()` | Return the total available stream ceiling, counting current owners. |
| `spawn(task)` | Send a bounded natural-language assignment including plan, relevant constraints, collaborators, check and any correction. Return a unique handle or false for a confirmed refusal. Throw on uncertain launch. |
| `wait(handles)` | Consume one queued native event. The map keys are task IDs. Keep pending notifications until consumed. |
| `steer(handle, message)` | Return true only after acknowledgment or observed uptake. |
| `close(handle)` | Retain returned evidence and verify the worker has released its scope. Return true on confirmation. |
| `verify(task, evidence)` | Independently compare candidate, checks and scope. Return true only on acceptance. |

Send `{type:"priority",id,priority}` for reprioritization. Worker events include `id` and the exact `handle`. Use `steer` with `message`, `result` with `evidence`, or `failed` with `reason`. The bridge allows one correction per assignment. A stalled or unknown event, changed plan, ambiguous launch or failed acknowledgment returns control to the manager for reconciliation. The host retains any live handles. Inspect actual workers and changes before resuming.

A `review` result means the assignments reached independent review. The manager must still check the integrated candidate, publish and read back the CR, and satisfy applicable approvals. A `blocked` result includes unresolved tasks. A `handoff` leaves the plan intact for a capable host.

## Desktop smoke procedure

Use a disposable repository and an authorized plan. Start two disjoint workers, keep one running and finish the other. Verify that a third starts before the first retires. Steer the running worker and confirm uptake. Deny a launch and fail an integration check. Confirm the manager delegates correction and checks the new candidate. Restart the manager, reconcile owners and resume from GitHub. Confirm it leaves verified work intact. Record actual observed session transitions and any missing host capabilities separately from the scripted test.
