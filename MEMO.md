# MEMO — Should Copperline turn on model routing in Pi?

**To:** VP of Engineering, Copperline · **From:** Kidanemaryam Melkamu · **Date:** 12 Dec 2026

## Recommendation

**Do not roll routing out yet.** On our 5 held-out tasks it cost 47% less than the strong model alone and
lost no task, but the cheap model alone cost 80% less and solved as many tasks as the strong model. The
evidence does not yet show that routing beats simply using the cheaper model, and its one step-up broke a run.
Run a larger test first (below).

## What we tested

A plugin for Pi that chooses the model before every call: the strong model to plan, the cheap model after
the first successful edit, and back to the strong model when commands keep failing. When the agent touches a file
under paths like `auth`, `payment` or `billing`, the routed setup uses the strong model (no held-out task touched one). We ran the same 5 real bug-fixing tasks (SWE-rebench,
through Harbor) three ways.

## What we found

| | A (strong only) | B (cheap only) | Best (routed) |
|---|---|---|---|
| Tasks solved | 1/5 | 1/5 | 2/5 |
| Cost at list prices (5 tasks) | $0.85 | $0.17 | $0.45 |
| Cost per solved task | $0.85 | $0.17 | $0.23 |
| Median wait per model call | 2.5 s | 3.0 s | 1.4 s |

- **Saved vs the strong model:** 47% of cost, no task lost. **Cost vs the cheap model:** 2.6× more, for one extra solved task, which on 5 tasks can be luck.
- **A switch is not free:** the new model starts without the cache. Before each step-down the router estimated the extra cost and a pay-back of about one call; in the traces the cheap model read the history from its own cache from the next call on.
- **A real failure:** when the router stepped *up* to the strong model mid-task, the provider rejected the call (HTTP 400) and the run ended. Policy 0.4.0 now allows a step-up only at a cold point; this is replayed, not yet run live.
- Costs are list-price estimates: we used free tiers and paid $0. Details: RESULTS.md, FAILURES.md, KNOWN_GAPS.md.

## What an engineer will see

- One line per decision in `trace.jsonl`: which model, which rule, and the estimated cost of staying vs switching.
- `/route` inside Pi: the latest decisions in plain words.
- A receipt at the end of each task: calls and tokens per model, the cost, the cache hit rate and an estimate of the cost if pinned to the strong model (the last two from plugin 0.1.1).

## How to turn it off

Set `COPPERLINE_ROUTER_OFF=1`, or type `/route off` in Pi. Pi then uses one model for every call, as today.

## Next step if you agree

1. Run policy 0.4.0 live (step-up only at a cold point, step-down only when it pays back, estimate v2): it is unit-tested and replayed on these traces, not yet run.
2. Rerun cheap-only vs routed on 30+ held-out tasks, 3 runs each, with paid limits, before deciding.
3. If routing still does not beat cheap-only, the cheaper answer is to pin the cheap model and keep the strong model for the sensitive paths.
