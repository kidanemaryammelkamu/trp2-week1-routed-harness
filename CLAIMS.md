# CLAIMS.md — every claim, how sure I am, and the file that proves it

Confidence: **High** = I saw it in a file I can open now. **Medium** = evidence exists but is small or indirect. **Low** = reasoning only, not measured.
Held-out result claims are filled in from `results/summary.md` (made by `scripts/compute_results.mjs`) after all runs finish.

## The plugin works

| # | Claim | Confidence | Evidence |
|---|---|---|---|
| 1 | The router loads inside Harbor runs on held-out tasks. | High | `traces/A/*.trace.jsonl`, first line: `"type":"plugin_loaded" ... "inHarbor":true` |
| 2 | Every model call has a decision record: engine input, engine advice, rule, floor, chosen model, and a stay-vs-switch cost estimate. | High | any `traces/*/*.trace.jsonl`, lines `"type":"decision"` |
| 3 | A model change takes effect at the next LLM call (virtual model): the request payload changed from `gemini-3.8-flash` to `gemini-3.5-flash-lite` on call 2. **But** that call failed with HTTP 400 "Function call is missing a thought_signature" — switching between models in the middle of a tool loop can break. The router has a fallback for that error, **but it only runs if Pi retries the call**; in the held-out runs Pi did not retry the 400, so the fallback never ran (claim 7). | High for the switch taking effect; **Low** that the fallback protects a run | `experiments/switch-test/out/trace-virtual.jsonl` seq 2–8, `stdout-virtual.txt` |
| 4 | The rules engine stepped down from strong (Gemini) to cheap (Nemotron) after a successful edit, in a real Pi run. | High (one run, outside Harbor) | `experiments/router-smoke/out/trace.jsonl`: 1 `step_down`, then calls on `openrouter/nvidia/nemotron-3.5-lightning:free` |
| 5 | In the routed configuration, the floor is applied after the engine, and task text cannot lower it (the floor reads only touched file paths). It is **not** checked for pinned runs (A, B), with routing off (start model is strong anyway), or on a retry (the retry keeps its model). No held-out task touched a sensitive path, so it never fired in Harbor. | High for the code path (unit tests); **untested in real runs** | `tests/core.test.ts` — 22/22 pass (`node --test tests/core.test.ts`, run 12 Dec) |
| 6b | The end-of-task receipt now includes the cache hit rate and a pinned-A cost estimate labelled "estimate". | Medium: added after the held-out runs; unit-tested, not yet seen in a real run | `core.ts receiptExtras()`; `tests/core.test.ts` "receipt extras" |
| 6 | Pinned configs A and B use only one model; routing off returns to the start tier. | High | `tests/core.test.ts`; `experiments/router-smoke/out-pinA/`; `traces/A/*`: 0 switches |
| 7 | The step-up rule fires on run signals: Best copier-2646 call 28 stepped up cheap → strong after 2 failed commands in a row. **But the switched call failed** (HTTP 400 thought_signature) and ended the run, so step-up does not work with this pool. | High that it fired; High that it failed | `traces/Best/copier-org__copier-2646.trace.jsonl` (last decision and usage lines); FAILURES.md scenario 3 |
| 8 | A stay/switch estimate is logged before every call (`stayVsSwitch`), and the one real held-out switch was estimated close to its reported cost ($0.0018 estimated vs $0.0017 reported, Best hermes-webui call 57). | High for the logging; **Low** for the held-out estimate (v1) in general: summed over all calls it is about half the reported cost (KNOWN_GAPS §3). Estimate v2 (plugin 0.2.0), checked on the same traces, sums within 7% (A +7%, B +3%, Best −5%), Medium: not run live |  `traces/Best/*.trace.jsonl`; `results/summary.md` "estimate vs reported usage"; `scripts/estimate_check.mjs` → `results/estimate_check.json` |
| 8b | Policy 0.4.0 (step-down only if it pays back within 3 calls; cost ceiling enforced; step-up only at a cold point) changes exactly one held-out Best decision: copier-2646 call 28 stays cheap instead of the step-up that got HTTP 400. | High for the replay (it calls the same `decide()`); **Low** that it helps in practice: not run live | `scripts/replay_policy.mjs`; `results/policy_replay.json` (208 decisions, 1 changed); `tests/core.test.ts` |

## Free-tier pacing (found in practice runs, not held-out)

| # | Claim | Confidence | Evidence |
|---|---|---|---|
| 9 | Without pacing, Gemini's free tier answered HTTP 429 after 18 calls. | High | `experiments/harbor-practice/2026-12-11_pelita-863_router-v0.1.0/trace.jsonl` |
| 10 | Request pacing alone was not enough (429 again, tokens per minute). | High | `experiments/harbor-practice/2026-12-11_pelita-863_router-v0.2.0-request-pacing/trace.jsonl` |
| 11 | Request + token pacing removed 429s: 41 calls, 0 errors with 429; longest wait 41 s. | High (one run) | `experiments/harbor-practice/2026-12-11_pelita-863_router-v0.2.0-token-pacing/trace.jsonl` |
| 12 | That run used all 40 calls without making an edit, so the cap was raised to 60 (policy 0.3.0), before held-out runs. | High | same trace (`call_cap_reached`); POLICY.md version history |

## Prompt caching

| # | Claim | Confidence | Evidence |
|---|---|---|---|
| 13 | Most input tokens were cache reads: cache hit rate A 86.2%, B 94.5%, Best 83.2%. | High | `results/summary.md` "brief figures", from `traces/*/*` |

## Held-out results (A, B, Best)

| # | Claim | Confidence | Evidence |
|---|---|---|---|
| 14 | Resolved held-out tasks: A 1/5, B 1/5, Best 2/5. | High that these are the results; **Low** that Best is really better: one task of difference on 5 tasks, one run each, can be luck | `runs/*/*/reward.txt`; `results/summary.md` |
| 15 | Reference cost (list prices, not money paid): A $0.8516, B $0.1731, Best $0.4541 for the 5 tasks. Best cost 47% less than A; B cost 80% less than A. | High for the arithmetic; Medium for the prices (cheap-model price varies by OpenRouter provider) | `results/summary.md`; `policy.json` prices |
| 16 | Best never had a lower reward than A on any task; but B (cheap only) solved as many tasks as A at a fifth of A's cost, and Best cost 2.6× B. | High (from the same files) | `results/summary.md` "Compared with A" |
| 19 | The step-down rule (strong → cheap after the first successful edit) fired on all 5 Best tasks, and the cheap model then read the history from its own cache from the next call on. | High | `traces/Best/*.trace.jsonl` decisions with `"rule":"step_down"`; e.g. hermes-webui calls 57 (cacheRead 0) and 58 (cacheRead 33,792) |

## Cost numbers are estimates

| # | Claim | Confidence | Evidence |
|---|---|---|---|
| 17 | Actual spend was $0; every $ figure is tokens × list prices in `policy.json`. | High | `policy.json` `reference_prices_per_million_usd`; receipts `"actualSpendUsd":0` |
| 18 | The cheap model's reference price ($0.05 / $0.16 per 1M) is a real price today. | **Medium** — the live OpenRouter page (12 Dec) shows it for 2 of 6 providers; the range is $0.02–$0.06 in / $0.096–$0.20 out, and the cache-read price is not shown | notes/MODEL_POOL.md; KNOWN_GAPS.md §2 |
