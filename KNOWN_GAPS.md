# KNOWN_GAPS.md — what is missing, weak or not verified

Every gap I know about is listed here. If a gap affects a number in RESULTS.md, it says so.

## 1. Missing features

| Gap | Effect | Why |
|---|---|---|
| **Sub-task routing level is not built.** Only one level exists: routing between calls (`copperline/auto` virtual model). | Requirement for two routing levels is only half met. No sub-task spec or sub-agent routing in the held-out runs. | Time. I chose a working, traced between-call router over two half-working levels. |
| **Engine "score" was not used in held-out runs.** All held-out runs use the `rules` engine. | Engines are swappable and both are unit-tested, but only `rules` has Harbor evidence. | Time and free-tier quota. |
| **Step-up into the strong model was never seen in a real run.** | The step-up rule is unit-tested only. Switching cheap → Gemini may hit Gemini's `thought_signature` rule; I added a fallback (go back to cheap and log it), but it is **not verified** live. | No practice run reached that state. |

## 2. Measurement limits

| Gap | Effect on RESULTS.md |
|---|---|
| **Free tiers, $0 actual spend.** Cost is reported as a **reference cost** = tokens × list prices in `policy.json` (Pi 1.8.0 model list). | Cost numbers are estimates at list price, not money paid. Labelled as such. |
| **Cheap model price not checked on the live OpenRouter page.** Pi 1.8.0 lists `nvidia/nemotron-3.5-lightning` at $0.05 / $0.16 per 1M; an older note of mine said $0.025 / $0.10. | Cheap-tier reference cost could be off by up to ~2×. TODO: check live page. |
| **OpenRouter free quota: 50 requests per day for all free models.** | B and the cheap part of Best are **quota-limited**. Tasks that stop on quota are labelled "quota-limited", not counted as model failures. Approved approach (program team, 11 Dec). |
| **Pacing makes runs slow on purpose** (seconds between calls, token window). | Latency numbers include deliberate waiting. They show free-tier time, not paid-tier time. |
| **Laptop slept during held-out A task 2 (pyinfra-1679)** — no trace lines from 02:12 to 09:02 EAT. | Wall-clock time for that task is not a fair latency number; RESULTS uses it with a note, or leaves it out of latency. |
| **Network errors during runs** (e.g. `UND_ERR_SOCKET`). Pi retries by itself. | When Pi's agent loop ends on an error and retries, our plugin writes an extra receipt line. Results use the **last** receipt in each trace. |
| **Reasoning effort fixed at `low` for all configs.** | The router chooses the model, not the effort, in held-out runs. |
| **Only 5 held-out tasks, one run each.** | Too few for strong statistics. Differences between A, B and Best can be luck. |

## 3. Design limits

| Gap | Effect |
|---|---|
| **Signals come from the message history.** After compaction, older edits and failures may be gone. | Engine input can "forget" after a compaction. The trace logs every compaction as a cache reset. |
| **Cache warm/cold is a guess**: warm if the last call was under 300 s ago (`cache.assume_warm_seconds`, not verified against provider docs). | Switch-cost estimates can be wrong when the guess is wrong. Each estimate is logged next to the actual cache tokens, so it can be checked. |
| **The call cap ends a run with an error** (`call_cap_reached`). | A capped run gets reward 0 even if the code was nearly fixed. |
| **Tuning was done on practice tasks** (pelita-863), then the policy was frozen at 0.3.0 before held-out runs. Cap was raised 40 → 60 after practice run 3. | Disclosed in POLICY.md version history. |

## 4. Not verified

- Gemini and OpenRouter cache lifetimes (we only see cache tokens in usage, not the lifetime).
- Provider terms of service for free tiers (no extra accounts were used).
