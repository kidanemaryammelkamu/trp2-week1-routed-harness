# Held-out run log (my notes, facts from traces)

## Config A (COPPERLINE_PIN=strong), started Fri 11 Dec 22:46 EAT

| # | Task | Job folder | Result | Notes |
|---|---|---|---|---|
| 1 | nesquena__hermes-webui-330 | D:\harbor-work\heldout-A\jobs\2026-12-11__22-46-30 | reward 0.0 | ~36m40s |
| 2 | pyinfra-dev__pyinfra-1679 | D:\harbor-work\heldout-A\jobs\2026-12-11__23-23-31 | reward 0.0 | finished 09:22 EAT; laptop slept overnight, see below |
| 3 | copier-org__copier-2646 | none | SKIPPED, to rerun | 09:22 EAT: Harbor registry `ApiConnectionError ... SSL: UNEXPECTED_EOF_WHILE_READING`; no job made. Script bug read task 2's folder as if it were task 3 and moved on. Script fixed (match trial by task name + newer than attempt start). |
| 4 | olofk__fusesoc-776 | D:\harbor-work\heldout-A\jobs\2026-12-12__09-22-45 | TODO_RUN | started 09:22 EAT |

### Task 2 events (from /logs/agent/router/trace.jsonl, times UTC)
- 21:02:31: call 3 failed with `fetch failed: other side closed (UND_ERR_SOCKET)` (network).
  Pi ended the agent loop, so our `agent_end` wrote a receipt after only 3 calls.
  Then Pi retried (call 4, reason "retry") and the run went on.
  -> Gap: a trace can hold more than one receipt line; use the LAST one.
- 23:12 to 06:02 UTC: no trace lines. The laptop was asleep (Windows sleep).
  Wall-clock time for this task is therefore NOT a fair latency number.
- 06:21 UTC: call 45 of 60, 7 successful edits, still on the strong tier (pinned).
