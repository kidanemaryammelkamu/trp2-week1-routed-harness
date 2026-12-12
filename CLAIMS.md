# CLAIMS.md — every claim, how sure I am, and the file that proves it

Confidence: **High** = I saw it in a file I can open now. **Medium** = evidence exists but is small or indirect. **Low** = reasoning only, not measured.
Held-out result claims are filled in from `results/summary.md` (made by `scripts/compute_results.mjs`) after all runs finish.

## The plugin works

| # | Claim | Confidence | Evidence |
|---|---|---|---|
| 1 | The router loads inside Harbor runs on held-out tasks. | High | `traces/A/*.trace.jsonl`, first line: `"type":"plugin_loaded" ... "inHarbor":true` |
| 2 | Every model call has a decision record: engine input, engine advice, rule, floor, chosen model, and a stay-vs-switch cost estimate. | High | any `traces/*/*.trace.jsonl`, lines `"type":"decision"` |
| 3 | A model change takes effect at the next LLM call (virtual model): the request payload changed from `gemini-3.8-flash` to `gemini-3.5-flash-lite` on call 2. **But** that call failed with HTTP 400 "Function call is missing a thought_signature" — switching between models in the middle of a tool loop can break. This is why the router has a fallback on that error. | High | `experiments/switch-test/out/trace-virtual.jsonl` seq 2–8, `stdout-virtual.txt` |
| 4 | The rules engine stepped down from strong (Gemini) to cheap (Nemotron) after a successful edit, in a real Pi run. | High (one run, outside Harbor) | `experiments/router-smoke/out/trace.jsonl`: 1 `step_down`, then calls on `openrouter/nvidia/nemotron-3.5-lightning:free` |
| 5 | Floors are applied after the engine, and task text cannot lower a floor. | High (unit tests) | `tests/core.test.ts` — 17/17 pass (`node --test tests/core.test.ts`, run 12 Dec) |
| 6 | Pinned configs A and B use only one model; routing off returns to the start tier. | High | `tests/core.test.ts`; `experiments/router-smoke/out-pinA/`; `traces/A/*`: 0 switches |
| 7 | Step-up (cheap → strong after 2 failed commands or 3 edits to one file) works. | **Low** — unit tests only, never seen in a real run | `tests/core.test.ts`; KNOWN_GAPS.md §1 |
| 8 | Switching to the strong model costs extra, and the estimate is logged before each call (`stayVsSwitch`). | Medium — estimate logged; whether it matches the actual bill is checked only by comparing with the `usage` line after | `traces/*/*.trace.jsonl` |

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
| 13 | On held-out A tasks, most input tokens were cache reads (86% and 93% on the first two tasks). | High | `results/summary.md` "Cache-read share", from `traces/A/*` |

## Held-out results (A, B, Best)

| # | Claim | Confidence | Evidence |
|---|---|---|---|
| 14 | Resolved tasks: A TODO_RUN/5, B TODO_RUN/5, Best TODO_RUN/5 | TODO_RUN | `results/summary.md` |
| 15 | Reference cost per config | TODO_RUN | `results/summary.md` |
| 16 | Where Best did worse than A | TODO_RUN | `results/summary.md` |

## Cost numbers are estimates

| # | Claim | Confidence | Evidence |
|---|---|---|---|
| 17 | Actual spend was $0; every $ figure is tokens × list prices in `policy.json`. | High | `policy.json` `reference_prices_per_million_usd`; receipts `"actualSpendUsd":0` |
| 18 | The cheap model's list price ($0.05 / $0.16 per 1M) is correct today. | **Low** — from Pi 1.8.0's model list, not checked on the live OpenRouter page | KNOWN_GAPS.md §2 |
