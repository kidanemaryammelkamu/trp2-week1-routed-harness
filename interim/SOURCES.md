# SOURCES — where each scenario mechanism is documented or observed

Sources are cited by the aliases in the brief's reference list ("The Routed Harness", References).
"Observed" means we saw it ourselves in a run whose files are committed in this repository.
Plugin feature ids (F1…F15) are from `notes/DESIGN_SKETCH.md`.

## Observed by us (our own runs)

| What we observed | Evidence files | Notes |
|---|---|---|
| A model change made by a Pi extension takes effect at the **next** LLM call (both `pi.setModel()` and a virtual model's `route()`). | `experiments/switch-test/out/trace-setmodel.jsonl`, `trace-virtual.jsonl`; write-up in `notes/PI_RECON.md` §7 | Pi 1.8.0 in a Docker container, free-tier Gemini key only. |
| Switching model on a `continuation` call (the call that answers a tool call made by the previous model) fails on Gemini with **HTTP 400 "Function call is missing a thought_signature"**, and the run ends with exit code 1. | `experiments/switch-test/out/stdout-setmodel.txt`, `stdout-virtual.txt`, trace seq 8 | Pi drops another model's thinking/signatures after a switch (Pi CHANGELOG 1.3.0; Pi docs `virtual-models.md` L84: keeping `previous` for `continuation` "keeps prompt caches and thinking signatures valid"). Other providers: **not verified**. |
| The first call of a session is a cold cache: `cacheRead 0`, `cacheWrite 0`. | `trace-setmodel.jsonl` (call 1 usage) | Size of a miss on a long session: **TODO_RUN**. |

## Scenario 1 — "Lazy reviews on payments" (cause: inside our plugin)

**Mechanism:** the policy file renamed the floor key (`floor` → `min_tier`), the plugin still reads the old key, finds no floor and uses the default tier. Review and plan tasks for `payments/` run below their floor on the cheap model. Spend falls, so the cost dashboard looks like good news.

| Claim in the scenario | Source |
|---|---|
| A policy decides; floors for sensitive work (e.g. `payments/`) are applied after the engine's answer, in code. | The brief, Requirement 1; our design F4 |
| The router changes model per call, and the change applies at the next call. | **Pi extensions** (`pi.setModel`, `model_select`); observed (see above) |
| A config key rename silently breaks a reader that still uses the old key. | Sim Hours library component `software/model-router@1.0.0`, fault `policy_field_renamed`. Not observed in our runs; it is a design risk for our own policy loader (F4). |
| Decoy: the premium provider status page incident (13:04–13:40) ends before the symptom window and does not explain the 10:12 start. | Scenario evidence `ev-premium-status`, `ev-audit`, `ev-router-obs` |

## Scenario 2 — "Cache gone cold?" (cause: a model provider, the premium account's API default)

**Mechanism:** the premium provider moved the account's default to API v2, whose usage record names cached input `cache_read_tokens` instead of `cached_tokens`. The cost dashboard and the routing receipts still read the old name, find nothing, and price every premium input token as uncached. The dashboard shows the cache "gone cold" and spend jumping, while the provider's own usage page shows a normal cached share and a normal bill. The cache never went cold; our numbers did. The fix is to pin API v1 until the readers learn the v2 names.

*Rewritten on 9 Dec after admission:* the first version (Pi template puts a timestamp at the start of every prompt) failed admission with `clean_world_shows_symptom`: its only safe action, pausing the runners, cannot be checked as a repair in this simulator (details in `interim/ADMISSION.md`). The timestamp idea stays in the scenario as a decoy, with the time line at the **end** of the prompt.

| Claim in the scenario | Source |
|---|---|
| Providers bill a cached prefix at a small share of the base input price; a miss pays full price. | **Prompt caching prices A**; **Prompt caching prices B** (the brief's worked example: read 0.05×, write 1.25× of base input, from Prompt caching prices A on 5 Dec 2026; live page re-check: TODO) |
| A cache hit needs an identical prefix; a line that changes on every call must go at the end, not the start. | **Prompt caching prices A**; the brief, "Who assembles the context?"; **Pi extensions** (`before_provider_request`) |
| Providers report cached input in their own usage fields, with their own names. | **Prompt caching prices A**; **Prompt caching prices B** |
| A usage-field rename makes readers that use the old name record zero cached tokens. | Sim Hours library component `software/llm-provider@1.0.0`, fault `usage_fields_renamed`. The v2 field names and the "pin v1" option are part of the fictional world, not a real provider's API. |
| Our plugin reads usage through Pi's normalised object (`input`, `cacheRead`, `cacheWrite`, `output`). | **Observed:** `experiments/switch-test/out/trace-setmodel.jsonl` (`notes/PI_RECON.md` §7) |
| Decoys: router 0.5.0 (09:05) changed only logging; the Pi template update (09:35) added its time line at the end of the prompt. | Scenario evidence `ev-router-release`, `ev-template-diff`, `ev-cache-doc`, `ev-premium-usage-page` |
| Simulated effect (Sim Hours world, not a real run): with the fault on the premium provider at minute 20, dashboard spend per 5 min was 107–137 before the fault and 130–182 after it, while the provider's own spend metric kept its old pace. | Sim Hours `world_simulate` on our world, 41 min, seed 7310 |

## Scenario 3 — "Reruns that never pass" (cause: Pi side, the shared runners; triggered by a plugin switch) — **based on what we observed**

*Admission status:* **failed** (simulator limit — see `interim/ADMISSION.md`). We keep it in the repo because it is the scenario built on what we observed, and PREDICTIONS.md still scores its trigger.

**Mechanism:** since routing policy v4, a step-down rule switches model right after green tests, on a `continuation` call. Pi drops the thought signature written by the previous model, and the economy provider rejects the history with HTTP 400 "missing thought_signature" — the same error we saw ourselves. To hide these failures, the shared Pi runners were changed at 10:05 to resend every rejected request 3 more times at once, with no delay. A 400 like this fails the same way every time, so the copies never pass; they push the economy key over its per-minute limit, come back as 429, and are copied again. Load explodes and other teams are rate-limited. The fast safe step is to pause the runners; the owner (dev tools) then turns the resend change off, and the plugin owner adds the no-switch rule.

| Claim in the scenario | Source |
|---|---|
| The exact 400 error text after a switch on a continuation. | **Observed:** `experiments/switch-test/out/stdout-setmodel.txt`, `stdout-virtual.txt` (Pi 1.8.0, Gemini free tier) |
| A plugin's model change applies at the next call. | **Pi extensions** (`pi.setModel`, `model_select`); observed (`trace-setmodel.jsonl`, `trace-virtual.jsonl`) |
| Pi drops thinking blocks from another model after a switch; keeping the model for a continuation keeps caches and thinking signatures valid. | The brief, Requirement 5; Pi docs `virtual-models.md` L84 and Pi CHANGELOG 1.3.0 (see `notes/PI_RECON.md` §7) |
| Sending the same history again gives the same 400. | Inferred from the error: the provider rejects the history itself, which a resend does not change. A real resend was **not verified** (our test run ended after the 400). |
| Resending failed requests at once, with no delay, multiplies load ("retry storm"). | Sim Hours library component `software/task-runner@1.0.0`, fault `retry_storm` (retries are copied only for 429 answers in the simulator). The runner settings change (`resend_rejected: 3`, `resend_delay_ms: 0`) is part of the fictional world. |
| A provider returns 429 when requests per minute exceed the plan limit. | **Gateway free-tier limits** (free-tier request limits). The numbers in the scenario's provider notice (120 → 15 per minute) are part of the fictional world, not a real provider's limits. |
| Decoy: the provider limit cut on 1 Dec happened a week before; with the old load the key stayed under 15 per minute, and the jump in 429s starts at 10:10, right after the runner change. | Scenario evidence `ev-provider-notice`, `ev-chat-oncall`, `ev-sessions-obs`, `ev-economy-obs`, `ev-runner-change` |
| Our plugin design answer: F10 no-switch rule ("never switch on a continuation that answers a tool call made by another model"). | `notes/DESIGN_SKETCH.md` F10 |

## Scenario 4 — "The receipts don't add up" (cause: a model provider)

**Mechanism:** the economy provider made API v2 the default for the account. v2 renames the usage
fields (`input_tokens`, `output_tokens`, `cache_read_tokens`). Readers that use the old names record
zero cached tokens, so the routing receipts and the cost dashboard drift from the provider's bill, and
the router's stay/switch estimates can no longer be checked against actual usage. The safe fix is to
pin API v1 until the readers are updated.

| Claim in the scenario | Source |
|---|---|
| A provider can report token usage that does not match its price sheet. | The brief's Interim document, "The problem" |
| Providers report cached input in their own usage fields, with their own names and prices. | **Prompt caching prices A**; **Prompt caching prices B** |
| The router must log estimates before a switch and the provider-reported cached/uncached tokens after it. | The brief, Requirement 3; our design F5, F12 |
| Pi passes usage to extensions as `input`, `cacheRead`, `cacheWrite`, `output`, `cost`; Pi fills `cost` from its catalog (`totalFromProvider: false`). | **Observed:** `experiments/switch-test/out/trace-setmodel.jsonl` (`notes/PI_RECON.md` §7) |
| A usage-field rename breaks readers silently. | Sim Hours library component `software/llm-provider@1.0.0`, fault `usage_fields_renamed`. The changelog text, the v2 field names and the "pin v1" option are part of the fictional world, not a real provider's API. |
| Decoy: Pi 1.8.1 (09:30) changed only terminal display, and the premium numbers stay correct after it. | Scenario evidence `ev-pi-release`, `ev-premium-obs`, `ev-audit` |
