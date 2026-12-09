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

## Scenario 2 — "Cache gone cold" (cause: Pi side, the shared prompt template)

**Mechanism:** a template change put a line that changes on every call (`Current time: {{now}}`) at the **start** of every prompt. Prefix caches only match when the start of the prompt is byte-for-byte the same, so every call misses the cache and input is billed at the full price. Spend per task almost doubles while task count and model mix stay the same.

| Claim in the scenario | Source |
|---|---|
| Providers bill a cached prefix at a small share of the base input price; a miss pays full price plus a cache write premium. | **Prompt caching prices A**; **Prompt caching prices B** (the brief's worked example: read 0.05×, write 1.25× of base input, from Prompt caching prices A on 5 Dec 2026; live page re-check: TODO) |
| A cache hit needs an identical prefix; any byte changed near the front of the request is a cache miss. | **Pi extensions** (`before_provider_request`); the brief, "Who assembles the context?"; **Prompt caching prices A** |
| Pi builds the system prompt, tool list and history (the template is Pi-side, not our plugin). | **Pi extensions**; `notes/PI_RECON.md` |
| Decoy: router 0.5.0 (09:05) changed only logging, and the model mix is unchanged. | Scenario evidence `ev-router-release`, `ev-router-obs`, `ev-audit` |
| Simulated effect (Sim Hours world, not a real run): pi-sessions `cached_tokens` fall to 0; spend per 5 min rises from about 124 to about 234 in the simulator. | Sim Hours `world_simulate` on our world with fault `prompt_prefix_changed` |

## Scenario 3 — "Reruns that never pass" (cause: Pi + provider, triggered by a plugin switch) — **based on what we observed**

**Mechanism:** a new step-down rule switches model right after a tool result (a `continuation` call). Pi drops the thought signature written by the previous model, and the economy provider rejects the history with HTTP 400 "missing thought_signature". Pi retries the failed request and CI reruns the failed task, but every retry sends the same history, so none can pass. The extra requests push the economy provider into 429 rate limiting for other teams.

| Claim in the scenario | Source |
|---|---|
| The exact 400 error text after a switch on a continuation. | **Observed:** `experiments/switch-test/out/stdout-setmodel.txt`, `stdout-virtual.txt` (Pi 1.8.0, Gemini free tier) |
| A plugin's model change applies at the next call. | **Pi extensions** (`pi.setModel`, `model_select`); observed (`trace-setmodel.jsonl`, `trace-virtual.jsonl`) |
| Pi drops thinking blocks from another model after a switch; keeping the model for a continuation keeps caches and thinking signatures valid. | The brief, Requirement 5; Pi docs `virtual-models.md` L84 and Pi CHANGELOG 1.3.0 (see `notes/PI_RECON.md` §7) |
| Pi re-sends a failed request (`request.reason = "retry"`). | Pi docs `virtual-models.md` L77–82 (`notes/PI_RECON.md`). How many times Pi retries a 400: **not verified** (our test run ended after the 400). |
| A provider returns 429 when requests per minute exceed the plan limit. | **Gateway free-tier limits** (free-tier request limits). The numbers in the scenario's provider notice (60 → 40 per minute) are part of the fictional world, not a real provider's limits. |
| Decoy: the provider limit change on 1 Dec happened days before the failures, and the 400 errors come before the 429s. | Scenario evidence `ev-provider-notice`, `ev-session-error`, `ev-economy-obs`, `ev-audit` |
| Our plugin design answer: F10 no-switch rule ("never switch on a continuation that answers a tool call made by another model"). | `notes/DESIGN_SKETCH.md` F10 |

## Scenario 4 — "The receipts don't add up" (cause: a model provider)

**Mechanism:** the economy provider renamed the cached-token field in its usage report. Readers that use
the old name record zero cached tokens, so the routing receipts and the cost dashboard drift from the
provider's bill, and the router's stay/switch estimates can no longer be checked against actual usage.

| Claim in the scenario | Source |
|---|---|
| A provider can report token usage that does not match its price sheet. | The brief's Interim document, "The problem" |
| Providers report cached input in their own usage fields, with their own names and prices. | **Prompt caching prices A**; **Prompt caching prices B** |
| The router must log estimates before a switch and the provider-reported cached/uncached tokens after it. | The brief, Requirement 3; our design F5, F12 |
| Pi passes usage to extensions as `input`, `cacheRead`, `cacheWrite`, `output`, `cost`; Pi fills `cost` from its catalog (`totalFromProvider: false`). | **Observed:** `experiments/switch-test/out/trace-setmodel.jsonl` (`notes/PI_RECON.md` §7) |
| A usage-field rename breaks readers silently. | Sim Hours library component `software/llm-provider@1.0.0`, fault `usage_fields_renamed`. The changelog text in the scenario is part of the fictional world. |
| Decoy: Pi 1.8.1 (09:30) changed only terminal display, and the premium numbers stay correct after it. | Scenario evidence `ev-pi-release`, `ev-premium-obs`, `ev-audit` |
