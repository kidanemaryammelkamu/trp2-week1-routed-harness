# RESULTS.md — does routing pay?

Held-out runs only: the 5 ids in HELDOUT.md, configs A, B and Best. No tuning task is reported.
Every number comes from `runs/` and `traces/` through `node scripts/compute_results.mjs`; its full output
(`results/summary.md`) is pasted unchanged in section 4.

## 1. The short answer

On these 5 tasks, **routing cost less than the strong model alone and solved no fewer tasks, but the cheap
model alone was cheaper still and solved as many tasks as the strong model.**

| | Passed | Reference cost (5 tasks) | Cost per passed task | Switches |
|---|---|---|---|---|
| A (strong only) | 1/5 | $0.8516 | $0.8516 | 0 |
| B (cheap only) | 1/5 | $0.1731 | $0.1731 | 0 |
| Best (routed) | 2/5 | $0.4541 | $0.2271 | 6 |

- Best cost 47% less than A and passed one more task (copier-2646). One task on five, one run each, is
  inside run-to-run noise: I do not claim Best is more accurate than A.
- B matched A's pass count at 20% of A's cost. On this evidence the honest recommendation is **not** "route
  everything": see MEMO.md.
- The one step-up (cheap → strong) failed with HTTP 400 and ended its run (FAILURES.md, scenario 3).

## 2. What was run

| Item | Value |
|---|---|
| Tasks | The 5 held-out SWE-rebench ids in HELDOUT.md (committed unchanged) |
| Harness | Harbor 0.28.0, built-in Pi adapter, Pi 1.8.0 (`--ak version=1.8.0`), reasoning effort `low` for all three |
| Plugin | copperline-router 0.1.0, policy 0.3.0 (frozen before the first held-out run), engine `rules` |
| A | same plugin, `COPPERLINE_PIN=strong`: every call on `google/gemini-3.5-flash-lite` |
| B | same plugin, `COPPERLINE_PIN=cheap`: every call on `openrouter/nvidia/nemotron-3.5-lightning:free` |
| Best | same plugin, routed: start strong, step down after the first successful edit, step up after 2 failed commands or 3 edits to one file, floors on sensitive paths |
| Same for all three | pacing, call cap 60, effort, Pi version, task list. Only the routing changes. |
| Runs | one counted run per task per config, one task at a time on one laptop (8 GB RAM). Setup failures before Pi started were retried; every attempt is listed in `runs/<config>/<task>/trials.txt`. B was run twice (first pass: every call rejected by OpenRouter's daily free limit), see KNOWN_GAPS.md. |

## 3. How to read the cost and time

- **Actual spend: $0** (free tiers). Every $ figure is a **reference cost** = reported tokens × list prices in
  `policy.json` (strong $0.30 in / $2.50 out / $0.03 cache read per 1M; cheap $0.05 / $0.16 / $0.01).
  The cheap model's price differs by OpenRouter provider ($0.02–$0.06 in, $0.096–$0.20 out; notes/MODEL_POOL.md).
- "Cached input" = cache reads (+ cache writes, which both providers reported as 0). "Uncached input" = the
  `input` field. Both come from the usage the provider reported, as passed on by Pi.
- **Agent minutes include deliberate pacing waits** ("Paced s" column) to stay under free-tier limits.
- **A pyinfra-1679 ran across an overnight laptop sleep**: its 559.6 agent minutes are not work time. This one
  task makes A's total agent time (615.9 min) unusable for comparison; without it A's other four tasks took
  56.2 agent minutes, Best's 29.1 and B's 69.2. Median latency per LLM call (pacing excluded) is not affected.
- **Quota-limited:** Best fusesoc-776 and ytmusicapi-909 ended after 4 calls rejected by OpenRouter's daily
  free limit (HTTP 429). fusesoc still passed.

## 4. Results per config (script output, unchanged)


Cost = reference cost: tokens x list prices in policy.json (Pi 1.8.0 built-in model list (cheap = paid twin of the :free model); to be checked on live provider pages). Actual spend: $0 (free tiers).

## Config A

| Task | Reward | Calls | Strong / cheap calls | Switches | Ref. cost | Agent min | Total min | Paced s | Cache-read share | Errors | Flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| nesquena__hermes-webui-330_interface | 0 | 61 | 60 / 0 | 0 | $0.1721 | 19.8 | 36.7 | 943 | 93% | network:1 503_busy:5 call_cap:1 | call cap |
| pyinfra-dev__pyinfra-1679_interface | 0 | 46 | 46 / 0 | 0 | $0.2137 | 559.6 | 598.1 | 467 | 86% | network:2 | – |
| copier-org__copier-2646 | 0 | 12 | 12 / 0 | 0 | $0.0461 | 1.1 | 4.2 | 25 | 24% | 503_busy:5 | 9 attempts (others failed in setup; the one where Pi ran is used) |
| olofk__fusesoc-776_interface | 1 | 61 | 60 / 0 | 0 | $0.1141 | 10.4 | 23.7 | 332 | 88% | call_cap:1 | call cap |
| sigma67__ytmusicapi-909_interface | 0 | 47 | 47 / 0 | 0 | $0.3055 | 24.9 | 27.4 | 1180 | 83% | 503_busy:7 | 7 attempts (others failed in setup; the one where Pi ran is used) |

**A totals:** 5/5 tasks run; resolved 1/5; reference cost $0.8516; cost per passed task $0.8516; agent minutes 615.9; calls 227; quota-limited tasks 0.

**A brief figures:** passed 1/5 held-out; cost split (reference prices) cached input $0.2625, uncached input $0.4218, output $0.1673; per passed task: cached $0.2625, uncached $0.4218, output $0.1673; cache hit rate 86.2% (cache-read tokens / all input tokens); median latency per LLM call 2.5 s (227 calls incl. failed ones; excludes router pacing waits); wall-clock per task 4.2, 23.7, 27.4, 36.7, 598.1 min; switches 0.

**A estimate vs reported usage:** 205 calls; sum of pre-call estimates $0.3253 vs reference cost of reported usage $0.7482; mean absolute error $0.0024 per call (estimates assume 1,000 output tokens).

## Config B

| Task | Reward | Calls | Strong / cheap calls | Switches | Ref. cost | Agent min | Total min | Paced s | Cache-read share | Errors | Flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| nesquena__hermes-webui-330_interface | 0 | 61 | 0 / 60 | 0 | $0.0389 | 8.9 | 11.4 | 52 | 96% | call_cap:1 | call cap; 3 attempts (others failed in setup; the one where Pi ran is used) |
| pyinfra-dev__pyinfra-1679_interface | 0 | 44 | 0 / 44 | 0 | $0.0165 | 17.0 | 19.2 | 31 | 93% | – | 4 attempts (others failed in setup; the one where Pi ran is used) |
| copier-org__copier-2646 | 0 | 61 | 0 / 60 | 0 | $0.0309 | 18.8 | 21.7 | 38 | 95% | call_cap:1 | call cap; 4 attempts (others failed in setup; the one where Pi ran is used) |
| olofk__fusesoc-776_interface | 1 | 42 | 0 / 42 | 0 | $0.0111 | 26.5 | 29.0 | 42 | 89% | – | 2 attempts (others failed in setup; the one where Pi ran is used) |
| sigma67__ytmusicapi-909_interface | 0 | 55 | 0 / 55 | 0 | $0.0757 | 14.9 | 17.4 | 38 | 94% | network:1 other:1 | 3 attempts (others failed in setup; the one where Pi ran is used) |

**B totals:** 5/5 tasks run; resolved 1/5; reference cost $0.1731; cost per passed task $0.1731; agent minutes 86.2; calls 263; quota-limited tasks 0.

**B brief figures:** passed 1/5 held-out; cost split (reference prices) cached input $0.1246, uncached input $0.0362, output $0.0123; per passed task: cached $0.1246, uncached $0.0362, output $0.0123; cache hit rate 94.5% (cache-read tokens / all input tokens); median latency per LLM call 3.0 s (263 calls incl. failed ones; excludes router pacing waits); wall-clock per task 11.4, 17.4, 19.2, 21.7, 29.0 min; switches 0. Estimated cost if the same tokens were billed at A's model prices: $0.7837 (an estimate: a pinned-A run would not use the same tokens).

**B estimate vs reported usage:** 259 calls; sum of pre-call estimates $0.1311 vs reference cost of reported usage $0.1731; mean absolute error $0.0002 per call (estimates assume 1,000 output tokens).

## Config Best

| Task | Reward | Calls | Strong / cheap calls | Switches | Ref. cost | Agent min | Total min | Paced s | Cache-read share | Errors | Flags |
|---|---|---|---|---|---|---|---|---|---|---|---|
| nesquena__hermes-webui-330_interface | 0 | 61 | 56 / 4 | 1 | $0.0918 | 7.4 | 19.3 | 324 | 85% | call_cap:1 | call cap; 3 attempts (others failed in setup; the one where Pi ran is used) |
| pyinfra-dev__pyinfra-1679_interface | 0 | 39 | 22 / 17 | 1 | $0.1292 | 4.7 | 6.6 | 89 | 79% | 503_busy:2 other:1 | 7 attempts (others failed in setup; the one where Pi ran is used) |
| copier-org__copier-2646 | 1 | 28 | 24 / 4 | 2 | $0.0880 | 6.5 | 9.0 | 125 | 79% | 503_busy:3 other:1 | 3 attempts (others failed in setup; the one where Pi ran is used) |
| olofk__fusesoc-776_interface | 1 | 53 | 33 / 20 | 1 | $0.0767 | 9.5 | 11.8 | 108 | 86% | 429_quota:4 | quota-limited; 3 attempts (others failed in setup; the one where Pi ran is used) |
| sigma67__ytmusicapi-909_interface | 0 | 27 | 23 / 4 | 1 | $0.0685 | 5.7 | 7.6 | 97 | 86% | 429_quota:4 | quota-limited; 3 attempts (others failed in setup; the one where Pi ran is used) |

**Best totals:** 5/5 tasks run; resolved 2/5; reference cost $0.4541; cost per passed task $0.2271; agent minutes 33.8; calls 208; quota-limited tasks 2.

**Best brief figures:** passed 2/5 held-out; cost split (reference prices) cached input $0.0984, uncached input $0.2042, output $0.1515; per passed task: cached $0.0492, uncached $0.1021, output $0.0758; cache hit rate 83.2% (cache-read tokens / all input tokens); median latency per LLM call 1.4 s (208 calls incl. failed ones; excludes router pacing waits); wall-clock per task 6.6, 7.6, 9.0, 11.8, 19.3 min; switches 6. Estimated cost if the same tokens were billed at A's model prices: $0.5438 (an estimate: a pinned-A run would not use the same tokens).

**Best estimate vs reported usage:** 192 calls; sum of pre-call estimates $0.1192 vs reference cost of reported usage $0.4119; mean absolute error $0.0016 per call (estimates assume 1,000 output tokens).
- switch at nesquena__hermes-webui-330_interface call 57: estimated $0.0018, reported-usage cost $0.0017
- switch at pyinfra-dev__pyinfra-1679_interface call 23: estimated $0.0030, reported-usage cost $0.0016
- switch at copier-org__copier-2646 call 24: estimated $0.0028, reported-usage cost $0.0019
- switch at olofk__fusesoc-776_interface call 34: estimated $0.0019, reported-usage cost $0.0015

## Compared with A (only tasks both configs finished)

| Config | Tasks compared | Resolved (cfg vs A) | Ref. cost (cfg vs A) | Cost change | Agent min (cfg vs A) | Time change | Tasks where cfg did worse than A |
|---|---|---|---|---|---|---|---|
| B | 5 | 1 vs 1 | $0.1731 vs $0.8516 | -80% | 86.2 vs 615.9 | -86% | none |
| Best | 5 | 2 vs 1 | $0.4541 vs $0.8516 | -47% | 33.8 vs 615.9 | -95% | none |

Note: agent minutes include deliberate pacing waits and, for A pyinfra-1679, an overnight laptop sleep (see KNOWN_GAPS.md).


## 5. Where Best did worse than A

- **Pass/fail:** on no task did Best fail where A passed. A passed fusesoc-776; Best passed fusesoc-776 and copier-2646.
- **Cost:** Best cost more than A on **copier-2646** ($0.0880 vs $0.0461). A's copier run ended early, after 12 calls and repeated Gemini 503 errors; Best's ran 28 calls and passed. On the other four tasks Best cost less than A.
- **Where Best did worse than B:** cost. B passed one task for $0.1731 in total; Best passed two for $0.4541.
  On hermes-webui ($0.0918 vs $0.0389) and pyinfra-1679 ($0.1292 vs $0.0165), both failed by both, Best spent more than B.
- **Behaviour:** Best's step-up (copier-2646, call 28) broke the run with an HTTP 400; A never switches, so it cannot hit this.
- Best's cache hit rate (83.2%) was lower than A's (86.2%) and B's (94.5%): each switch starts the new model on a cold cache.

## 6. What limits these numbers

- **5 tasks, 1 run each.** One task more or less changes a pass rate by 20 points.
- **The model pool is two low-cost models**, not Copperline's frontier model. Savings against a frontier model would be different in size.
- **Estimates vs reported usage:** the pre-call stay/switch estimates sum to about half of the reported cost (A $0.3253 vs $0.7482; Best $0.1192 vs $0.4119). The four step-down switches whose next call succeeded were estimated within $0.0014 of their reported cost (hermes $0.0018 vs $0.0017, pyinfra $0.0030 vs $0.0016, copier $0.0028 vs $0.0019, fusesoc $0.0019 vs $0.0015). Why: KNOWN_GAPS.md §3.
- **Receipt fields:** the cache hit rate and the "if pinned to A's model" estimate are computed here from the traces, not printed in the plugin's receipt (KNOWN_GAPS.md).
