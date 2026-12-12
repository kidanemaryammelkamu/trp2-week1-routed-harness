# FAILURES.md — what went wrong, matched to PREDICTIONS.md

Final, after all held-out runs (12 Dec 2026). Outcomes come from `node scripts/check_predictions.mjs`, which
scans every router trace in `traces/` and `experiments/`; its output is `results/predictions_check.json`.
PREDICTIONS.md is unchanged since tag `interim-submission`.

## Part 1 — The four predicted scenarios

Each outcome uses the scenario's own "counts as happened if" line from PREDICTIONS.md.

| # | Scenario | Predicted p | Happened? | Evidence |
|---|---|---|---|---|
| 1 | Floor silently not applied | 0.10 | **0** | Scan: 0 decisions chose cheap while touching a floor path (auth, payment, billing, security, crypto, secret, token). No held-out task touched such a path, so the floor was never tested in Harbor; it is tested in `tests/core.test.ts` ("task text cannot lower a floor"). |
| 2 | Cache only *looks* cold | 0.15 | **0** | Needs proof that the provider served cached tokens our numbers missed. We have no provider-side usage data for the free tiers, so this cannot be shown. Both providers did report cached tokens: Gemini on 362 of 410 calls the estimator called warm, Nemotron on 279 of 294. |
| 3 | 400 thought_signature after a switch | 0.60 | **1** | **Best copier-2646, call 28** (`traces/Best/copier-org__copier-2646.trace.jsonl`): the rules engine saw 2 failed commands in a row on the cheap model, the policy fired `step_up` (cheap → strong), and Gemini answered HTTP 400 "Function call is missing a thought_signature". It was the first call after the switch. Pi did not retry a 400, so the run ended there. The task still scored 1: the fix was already in the code. |
| 4 | Provider usage report misses cached tokens | 0.20 | **0** | Nemotron via OpenRouter reported `cacheRead` > 0 on 279 of 294 warm calls (e.g. Best hermes-webui call 58: 33,792 cached). The 0s seen in the small 11 Dec smoke run were real misses on short prompts, not a missing report. |

**Brier score:** mean of (p − outcome)² = ((0.10−0)² + (0.15−0)² + (0.60−1)² + (0.20−0)²) / 4
= (0.01 + 0.0225 + 0.16 + 0.04) / 4 = **0.058**.

**Why each miss happened or did not:**
- **Scenario 3 happened, but only on a step-up into Gemini.** The four step-downs (Gemini → Nemotron) all worked: Nemotron accepted Gemini's tool history. The one step-up (Nemotron → Gemini) failed, because Gemini requires its own `thought_signature` on earlier tool calls, and calls made by Nemotron have none. My fallback ("on a thought_signature error, go back to cheap") only runs when Pi retries the call, and Pi does not retry an HTTP 400, so the fallback never fired. That is a gap in my plugin, now in KNOWN_GAPS.md.
- **Scenario 1 did not happen because nothing tested it.** No held-out task touched a sensitive path; my low probability was right for the wrong reason.
- **Scenarios 2 and 4 did not happen:** Pi gives the plugin one normalised usage object, and both providers filled `cacheRead`.

## Part 2 — Failures I did not predict (from real runs)

| Failure | Where seen | Effect | What I did |
|---|---|---|---|
| Free-tier HTTP 429 on Gemini (requests, then tokens per minute) | practice runs v0.1.0, v0.2.0 (`experiments/harbor-practice/`) | runs stopped | request pacing, then token pacing (policy 0.2.0); 0 429s on Gemini afterwards |
| OpenRouter free daily limit (`free-models-per-day`, 50) used up | Best fusesoc-776 and ytmusicapi-909 (4 rejected calls each, near the end); first B pass (every call rejected) | Best tasks ended early; first B pass did no model work | Best not rerun (flagged quota-limited); B rerun with a second OpenRouter account (1000/day). See KNOWN_GAPS.md |
| Task used all 60 calls (`call_cap_reached`) | A hermes-webui, A fusesoc (still solved), B hermes-webui, B copier, Best hermes-webui | run ends with an error; reward 0 unless the fix is already in | cap raised 40 → 60 before held-out (policy 0.3.0); not changed after |
| Step-up fallback did not fire | Best copier-2646 call 28 (scenario 3 above) | run ended after the 400 | not fixed: plugin frozen before held-out runs |
| HTTP 503 / UNAVAILABLE "high demand" from Gemini; one 502 | A and Best, several tasks | slower; Pi retried; A copier-2646 ended after repeated 503s at 12 calls | none (provider side) |
| Network errors (`fetch failed`, `UND_ERR_SOCKET`) | A hermes-webui, A pyinfra | Pi ended the loop and retried; plugin wrote an extra early receipt | results use the last receipt |
| Laptop slept overnight | A pyinfra-1679 (no trace lines 02:12–09:02 EAT) | its time numbers are not real work time | "never sleep on power" set 12 Dec |
| WSL crashed (memory full, `wsl.exe` fault 0xc0000409) | Best pyinfra-1679 mid-run, 12 Dec 14:00 | run lost, no output | Docker restarted; task rerun from the start |
| Our run script skipped a task after a Harbor registry error | A copier-2646 (12 Dec 09:22) | task not run | script fixed to match trials by task name and start time |
| Setup failures before Pi started: IPv6 route unreachable for Docker Hub, GitHub clone cut ("early EOF"), nvm load failure | many attempts, 11–12 Dec | trial never reached Pi (no model call) | IPv6 off in WSL, nvm via curl (`METHOD=script`), git HTTP/1.1, up to 8 attempts 90 s apart |
