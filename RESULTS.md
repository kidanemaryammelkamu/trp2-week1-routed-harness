# RESULTS.md — does routing pay?

**Status: draft.** Held-out runs are in progress (12 Dec). Every number below comes from
`results/summary.md`, made by `node scripts/compute_results.mjs` from `runs/` and `traces/`.
Nothing is typed by hand. Missing numbers say TODO_RUN.

## 1. The short answer

TODO_RUN — written after all A, B and Best runs: does Best save money or time compared with A, and what does it cost in solved tasks?

## 2. What was run

| Item | Value |
|---|---|
| Tasks | The 5 held-out SWE-rebench ids in HELDOUT.md (committed unchanged). No tuning task is reported here. |
| Harness | Harbor 0.28.0, built-in Pi adapter, Pi 1.8.0 (`--ak version=1.8.0`), reasoning effort `low` |
| Plugin | copperline-router 0.1.0, policy 0.3.0 (frozen before the first held-out run), engine `rules` |
| A | same plugin, `COPPERLINE_PIN=strong`: every call on `google/gemini-3.5-flash-lite` |
| B | same plugin, `COPPERLINE_PIN=cheap`: every call on `openrouter/nvidia/nemotron-3.5-lightning:free` |
| Best | same plugin, routed: starts strong, steps down after a successful edit, steps up on failure signals, floors on sensitive paths |
| Same for all three | pacing, call cap 60, effort, Pi version, task list. Only the routing changes. |
| Runs | one attempt per task per config, one task at a time on one laptop (8 GB RAM) |

## 3. How to read the cost

- **Actual spend: $0.** Both models were used on free tiers.
- Every $ figure is a **reference cost** = tokens × list prices in `policy.json`
  (strong $0.30 in / $2.50 out / $0.03 cache read per 1M; cheap $0.05 / $0.16 / $0.01 per 1M,
  from Pi 1.8.0's model list; the cheap price is not checked on the live page, see KNOWN_GAPS.md).
- So the cost columns answer "what would this have cost at list price", **an estimate**.

## 4. Results per config

TODO_RUN — paste `results/summary.md` here after the last run (tables for A, B, Best and the comparison with A).

## 5. Where Best did worse than A

TODO_RUN — from the "Tasks where cfg did worse than A" column. Said plainly, task by task.

## 6. What affects these numbers

- **Small sample:** 5 tasks, 1 run each. One task more or less solved changes the rate by 20 points.
- **Quota-limited runs:** OpenRouter's free tier allows 50 requests per day for all free models.
  Tasks that stopped on this limit are flagged "quota-limited" and are not model failures.
- **Time includes waiting on purpose:** pacing waits ("Paced s" column) to stay under free-tier limits.
- **A pyinfra-1679:** the laptop slept overnight during this task, so its time (≈560 agent minutes) is not real work time.
- **A copier-2646:** skipped on the first pass by a bug in our run script (Harbor network error), then rerun. See FAILURES.md.
- **Caching:** on A, most input tokens were cache reads (86–93% on the first two tasks), so the strong model's real cost per call was much lower than its input price suggests. This matters for switching: a switch makes the new model read the history fresh, without cache.
