# FAILURES.md — what went wrong, matched to PREDICTIONS.md

**Status: provisional.** Written during the held-out runs (12 Dec, A in progress; B and Best not run yet).
Outcomes are re-checked with `node scripts/check_predictions.mjs` after the last run; the scan result is in
`results/predictions_check.json`. PREDICTIONS.md is unchanged since tag `interim-submission`.

## Part 1 — The four predicted scenarios

Each outcome uses the scenario's own "counts as happened if" line from PREDICTIONS.md.

| # | Scenario | Predicted p | Happened? (1/0) | Evidence |
|---|---|---|---|---|
| 1 | Floor silently not applied | 0.10 | **0** | Scan: 0 decisions chose cheap while touching a floor path (auth, payment, billing, security, crypto, secret, token). Floors are applied last in `core.ts decide()`; unit test "task text cannot lower a floor" passes. |
| 2 | Cache only *looks* cold | 0.15 | **0** | To count, we must show the provider served cached tokens that our numbers missed. We have no provider-side usage page for the free tiers, so this cannot be shown. Gemini reports `cacheRead` (141 of 159 warm calls > 0). |
| 3 | 400 thought_signature after a switch | 0.60 | **0 so far** | Scan: 0 thought_signature errors in our router runs. The only one we saw was the 9 Dec switch probe, made **before** the predictions were committed, so it does not count. Why it did not happen: held-out A is pinned (no switches); the one real switch (smoke run step-down) went **Gemini → Nemotron**, a different provider, which accepted the history. |
| 4 | Provider usage report misses cached tokens | 0.20 | **0 (not proven)** | Nemotron via OpenRouter showed `cacheRead = 0` on 3 of 3 calls the estimator called warm (`experiments/router-smoke/out/trace.jsonl`). But those prompts were small (~1,750–1,870 input tokens), and we cannot tell a real cache miss from a missing report without the provider's own data. The rule requires the cause to be the report, so we score 0 and record it as **not determined**. |

**Brier score (provisional):** mean of (p − outcome)² = ((0.10−0)² + (0.15−0)² + (0.60−0)² + (0.20−0)²) / 4
= (0.01 + 0.0225 + 0.36 + 0.04) / 4 = **0.108**. Most of it comes from scenario 3 (0.36).

**What I learned about my predictions:** I gave scenario 3 the highest probability because I had seen it
myself. But I then built the router so that it rarely switches inside a tool loop, and config A never
switches at all. My own design lowered the chance, and I did not update for that. B and Best runs may still
change scenario 3 and 4 — TODO_RUN.

## Part 2 — Failures I did not predict (from real runs)

| Failure | Where seen | Effect | What I did |
|---|---|---|---|
| HTTP 429 on Gemini free tier (too many requests, then too many tokens per minute) | practice runs v0.1.0, v0.2.0 (`experiments/harbor-practice/`) | runs stopped | added request pacing, then token pacing (policy 0.2.0); 0 429s in the next run |
| Run used all calls before any edit | practice run 3 (40 calls) and held-out A task 1 hermes-webui (60 calls, `call_cap_reached`) | reward 0 | cap 40 → 60 before held-out (policy 0.3.0); still hit on A task 1 |
| HTTP 503 "high demand" from Gemini | held-out A task 1 (5 calls) | slower; Pi retried | none needed, Pi retries |
| Network errors (`fetch failed`, `UND_ERR_SOCKET`, connect timeout) | held-out A tasks 1 and 2 | Pi ended the agent loop then retried; our plugin wrote an extra early receipt | results use the **last** receipt; listed in KNOWN_GAPS |
| Laptop went to sleep overnight | held-out A task 2 pyinfra (no trace lines 02:12–09:02 EAT) | wall time 598 min is not real work time | flagged in RESULTS; power setting to be changed |
| Our run script skipped a task: Harbor's registry call failed (`SSL: UNEXPECTED_EOF_WHILE_READING`) before any job was made, and the script read the previous task's folder as success | held-out A task 3 copier-2646 (12 Dec 09:22) | task not run; no model call made | script now matches the trial by task name and start time; copier rerun for A |
| Harbor setup failures: IPv6 "network unreachable", nvm/npm download errors, setup timeout | oracle and practice setup (11 Dec) | trial never started | disabled IPv6 in WSL, npm retry settings, setup-timeout ×4, auto-retry only when no agent output exists |
