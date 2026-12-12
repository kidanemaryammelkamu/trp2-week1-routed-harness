# Copperline routing policy — version 0.4.0 (held-out runs used 0.3.0)

The rules live in one file: `pi-agent/extensions/copperline-router/policy.json`.
The router's engines only **advise** ("I think the cheap model is fine now"). **This policy decides.**
If you change a rule, change the version number too.

## 1. Which models are allowed

| Tier | Model | Provider | Why |
|---|---|---|---|
| Strong | Gemini 3.5 Flash Lite | Google | The better model; used for planning and for hard moments |
| Cheap | Nemotron 3.5 Lightning (free tier) | OpenRouter | Much cheaper per token; used for the routine work |

No other model can be chosen. A task always **starts on the strong model**, because reading the issue and
planning the fix is the hardest part.

## 2. Limits per task

| Limit | Value | What happens |
|---|---|---|
| Model calls | 60 at most | The run stops and is marked "call cap reached" |
| Cost ceiling | $0.60 at list prices | From 0.4.0: when the task's reference cost so far is above it, the strong model is replaced by the cheap one (a floor still wins). The receipt also flags it (`overCostCeiling`). Our real spend is $0 on free tiers |
| Time target | 30 minutes | A target only: the plugin does not enforce or log it. RESULTS.md reports each task's wall-clock time against it |

These are starting values. They may change after tuning runs; every change bumps the version.

## 3. Floors (the router can never go below these)

If a file the agent has **touched** (read, edited or written) has a path containing **auth, payment, billing,
security, crypto, secret or token**, the routed configuration (Best) uses the strong model. The floor is checked
**after** the engine gives its advice, as the last step of the routing decision, in code. The floor looks only at
touched paths, and neither engine uses the task text (it is recorded in the trace but not read by any rule), so
nothing written in the task can switch a floor off.

**When the floor is not checked** (these steps come before it in the code):
- **Pinned runs** (configurations A and B): every call uses the pinned model. B is the cheap-only baseline on purpose.
- **Routing off**: every call uses the start model, which is the strong model, so this is never below the floor.
- **A retry of a failed call**: the call stays on the model it was already on. If that was the cheap model, a
  retry can be cheap even on a sensitive path; the next new call is checked again.
- **Call cap reached**: the task stops; there is no next call.

In the held-out runs no task touched a sensitive path, so the floor never fired in Harbor. It is tested in `tests/core.test.ts`.

## 4. When the router steps down (strong → cheap)

After the first file edit that works, the router moves to the cheap model **once**.
Switching throws away the warm prompt cache, so we accept that one planned cache miss and do not switch back and forth.

**From 0.4.0, the switch must pay:** before the call, the router estimates staying vs switching (prefix size, cache
warm or cold, both price lists). It steps down only if the extra cost of the cache miss is paid back by the cheaper
calls within **3 calls**. Otherwise it stays and logs `no_switch: step_down pays back after N calls`. With a cold
cache (after a pause or a compaction) switching is cheaper at once, so it always passes.

## 5. When the router steps up (cheap → strong)

Two warning signs:
1. **Two failed commands in a row** (for example, tests or a script exit with an error).
2. **The same file edited 3 times** (the model is going in circles).

On either sign the router moves back to the strong model, **at most once per task**.

**From 0.4.0, only at a cold point:** the step-up waits until a new user turn or a cold cache (for example after a
compaction). Inside a warm tool loop it stays and logs `no_switch: step_up waits for a cold point`. Why: the only
held-out step-up (Best copier-2646, call 28, warm, mid tool loop) got HTTP 400 "missing thought_signature" from
Gemini and ended the run. In a single-prompt Harbor task the only user turn is the first one, so in practice a
step-up now needs a compaction first.

Safety guard, **with a condition**: if Pi **retries** a call after Gemini rejected it with "thought_signature" or
HTTP 400, the router sends the retry to the cheap model and writes `step_up_guard_fallback`. The guard only works
when Pi retries. In the held-out runs the one step-up (Best copier-2646, call 28) got exactly this HTTP 400, **Pi did
not retry it, so the guard never ran and the task ended**. That is why, from 0.4.0, the step-up waits for a cold point (above).

## 6. When the router never switches

- **On a retry** of a failed request: the retry stays on the same model (`no_switch_on_retry`).
- **On "too many requests" (HTTP 429)**: this is the same rule. Pi retries the call, the router keeps the same model
  and its pacing waits before sending. A rate limit is not the model's fault.
- **Otherwise, only the two switches above exist.** There is no separate "inside a tool loop" check in the code: the
  planned step-down and step-up are the only ways the model changes, and each happens at most once per task
  (`no_switch: step_down already used`, `no_switch: step_up not allowed`).

## 7. Pacing (staying under free-tier limits)

The router waits between calls:
- at least **4.5 s** between calls to the strong model and **3.5 s** to the cheap one (requests per minute), and
- for the strong model, long enough that the tokens sent in the last 60 s stay under **80% of 250,000** (tokens per minute).

Why: the free tiers allow about 15 (Gemini) and 20 (OpenRouter) requests per minute, and Gemini also limits tokens
per minute. Every call resends the whole conversation (35,000–47,000 tokens once the code is read).
Practice run 1 (11 Dec): 18 calls in 32 s → HTTP 429. Practice run 2 (request pacing only): about 230,000 tokens
in 37 s → HTTP 429 again. Both were practice tasks, not held-out tasks.

## 8. How to switch routing off

Set `COPPERLINE_ROUTER_OFF=1` before starting Pi, or type `/route off` inside Pi (`/route on` turns it back on).
The router then always uses the start model (the strong model), like a normal Pi session. The first trace line
(`plugin_loaded`) shows `"routing":"off"`, and `/route off` writes a `routing_toggled` line.

## 9. Where each rule is in the code

All decisions are made in `decide()` in `core.ts` (lines 103–141), in this order: call cap → pinned → off → retry →
engine advice → once-only rules → **cold-point step-up → pay-back check → cost ceiling** → floor. The engines
(`rulesEngine`, `scoreEngine`) only return advice. `index.ts` prices stay vs switch **before** calling `decide()`
(line 123, estimate v2) and passes the result in (line 129).

| Rule (section) | Code | Enforced? |
|---|---|---|
| Allowed models (1) | `policy.json` `models`; `index.ts` route() picks only these two | Yes |
| Start on strong (1) | `policy.json` `start_tier`; `index.ts` line 113 | Yes |
| Call cap (2) | `core.ts` lines 104–106; `index.ts` line 149 stops the task | Yes |
| Cost ceiling (2) | `core.ts` line 134 (0.4.0); also flagged in the receipt (`index.ts` line 81) | Yes, from 0.4.0 |
| Time target (2) | none | No (target only) |
| Floor (3) | `core.ts` `floorHit()` lines 93–101; applied last at line 138 | Yes, in Best; skipped in the cases listed in §3 |
| Step-down (4) | advice: `core.ts` line 56; once-only: line 116; pay-back check: line 130 (0.4.0) | Yes |
| Step-up (5) | advice: `rulesEngine` in `core.ts` lines 53–69; once-only: line 117; cold point only: line 122 (0.4.0) | Yes |
| Step-up guard (5) | `index.ts` line 135 | Only when Pi retries |
| No switch on retry / 429 (6) | `core.ts` line 110 | Yes |
| Pacing (7) | `index.ts` `pace()` line 42; `core.ts` `paceDelayMs` line 145, `tokenWaitMs` line 154 | Yes |
| Off switch (8) | `core.ts` line 109; `/route` command `index.ts` line 192 | Yes |

**Checking a policy change against past runs:** `node scripts/replay_policy.mjs` runs the current `decide()` over
every recorded Best decision (`results/policy_replay.json`). For 0.4.0: 208 decisions replayed, **1 changed**:
Best copier-2646 call 28 now stays on the cheap model instead of the step-up that got HTTP 400. Its outcome under
0.4.0 is unknown (not run).

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1.0 | 11 Dec 2026 | First policy |
| 0.2.0 | 11 Dec 2026 | Added pacing after HTTP 429 in practice runs (tuning, not held-out): requests and tokens per minute |
| 0.3.0 | 11 Dec 2026 | Call cap raised from 40 to 60 for all configurations: practice run 3 (pelita-863, not held-out) used all 40 calls before making any edit. Frozen before the held-out runs started. |
| 0.3.0 (text only) | 12 Dec 2026 | After the held-out runs: wording made exact so every rule matches the code (when the floor is skipped, the step-up guard's retry condition, no separate tool-loop check, cost ceiling is a flag). **No rule or value in `policy.json` changed.** |
| **0.4.0** | 12 Dec 2026 | After the held-out runs, from grading feedback: (1) a step-down happens only if the stay-vs-switch estimate says it pays back within 3 calls; (2) the cost ceiling is enforced (over $0.60 → cheap model; a floor still wins). (3) a step-up waits for a cold point (new user turn or cold cache); (4) switch estimate v2 (next call looks like the last one). Checked with `scripts/replay_policy.mjs` against all 208 held-out Best decisions: **1 decision changes** (copier-2646 call 28, the step-up that got HTTP 400); every real step-down paid back in 1 call; the dearest Best task cost $0.1292. **The held-out runs used 0.3.0.** |
