# Model pool — evidence (checked 11 Dec 2026)

## Decision
| Tier | Model | Provider | API model id |
|---|---|---|---|
| Cheap (default) | Nemotron 3 Ultra | OpenRouter (served by Nvidia) | `nvidia/nemotron-3-ultra-550b-a55b:free` |
| Expensive (hard calls) | Gemini 4 Hydrogen | Google AI Studio (Gemini API) | `gemini-4-hydrogen` |

Two different providers: OpenRouter and Google.

## Reference prices (USD per 1M tokens, checked 11 Dec 2026)
We use free tiers, so **actual spend is $0**. Reference prices are the published paid prices of the
same models. Reference spend = tokens x these prices. It is an estimate, not money saved.

| Model | Input | Output | Cached input | Source |
|---|---|---|---|---|
| Gemini 4 Hydrogen | 1.50 | 7.50 | 0.075 (implicit caching only) | Gemini pricing page (ai.google.dev/gemini-api/docs/pricing → aistudio.google.com/docs/pricing), Standard tier |
| Nemotron 3 Ultra (paid id `nvidia/nemotron-3-ultra-550b-a55b`) | 0.30 | 1.20 | not listed | OpenRouter `/api/v1/models` pricing field (0.0000003 / 0.0000012 per token) |

Price gap: input 1.50 / 0.30 = **5.0x**; output 7.50 / 1.20 = **6.25x**. Both ≥ 3x. ✅

Note: the Gemini page also says "Starting January 12, 2027, cache writes on all Gemini 4 models cost
1.25x your service tier's base input rate." Not relevant to our runs (December 2026).

### Rejected pair
Gemini 3.8 Flash ($0.75 / $3.75, price through 31 Dec 2026) with Nemotron 3 Ultra: input gap
0.75 / 0.30 = 2.5x — fails the 3x rule.

## Smoke tests (11 Dec 2026, prompt "Say hi in 3 words.", $0)
| Model | Status | Time | Reported usage |
|---|---|---|---|
| Nemotron 3 Ultra :free | 200 | 1.97 s | prompt 23, completion 16 (reasoning 11), cached_tokens 0, cost 0 |
| Gemini 4 Hydrogen (try 1) | timeout | > 180 s | — |
| Gemini 4 Hydrogen (try 2) | 200 | 3.4 s | prompt 41, candidates 6, thoughts 306 |
| Gemini 3.8 Flash | 200 | 82.3 s | prompt 7, candidates 4, thoughts 299 |

Field names seen: OpenRouter `usage.prompt_tokens_details.cached_tokens` and `usage.cost`;
Gemini `usageMetadata.promptTokenCount`, `candidatesTokenCount`, `thoughtsTokenCount`.

## Not yet tested (TODO_RUN)
- Full first Pi request (~33K tokens) through each model.
- A tool call finishing end to end inside Pi.
- Dashboard limits on each account.

## Our own Gemini free-tier limits (AI Studio → Rate Limit page, Default Gemini Project, seen 11 Dec 2026 19:14 EAT)
| Model | RPM | TPM | RPD |
|---|---|---|---|
| Gemini 3.8 Flash | 5 | 250K | 20 |
| Gemini 4 Hydrogen | 5 | 250K | 20 |
| Gemini 3.6 Flash | 5 | 250K | 20 |
| Gemini 3.5 Flash Lite | 15 | 250K | 500 |
| Gemini 3.1 Flash Lite | 15 | 250K | 500 |
| Gemma 4 31B | 30 | 16K | 14.4K |
RPD resets at midnight Pacific time (= 11:00 EAT). Limits are per project, not per key.
Consequence: Gemini 4 Hydrogen (20/day) cannot run ~5 tasks x 30-80 requests. Gemma 4 has 16K TPM,
below Pi's ~33K-token first request. **Pool decision above must be revisited.**
Tutor (Abdulhamid, #all-week-1, 11 Dec): "It is acceptable to use a model which gives you higher quota."

Our question to Abdulhamid (Slack DM, 11 Dec): may we cap model calls per task in the policy, and
report a run that hits the quota as "quota-limited" in RESULTS.md and KNOWN_GAPS.md?
Answer (Abdulhamid, Slack DM, 11 Dec 2026, 7:37 PM EAT): "Try your best to have your configuration
fit what's needed, and if not possible you can do as you said."
-> Plan: try full A/B/Best on all held-out ids; if the quota runs out, cap and label "quota-limited".

Same question to Yonatan (Slack DM, 11 Dec 2026, 7:44 PM EAT): "you could use multiple accounts, and get
api after that you could just implement a way to change mid task the same model but from different api.
But then you need to be careful on the cost calculation." Our decision: no extra accounts (Maedot's guide:
extra keys do not add quota; provider terms on multiple accounts not checked). Keep the cap plan.

## Pool v2 (decided 11 Dec 2026 evening)
| Role | Pi provider/id (built into Pi 1.8.0) | Pi's listed price in/out per 1M |
|---|---|---|
| A, strong | google / gemini-3.5-flash-lite | $0.30 / $2.50 (cacheRead $0.03) |
| B, cheap  | openrouter / nvidia/nemotron-3.5-lightning:free | $0 (free); paid twin listed $0.05 / $0.16 |
Source: Pi 1.8.0 model list, dist/bundle/chunks/chunk-6FED4JSS.js. Gap with Pi's paid-twin price:
6x input, 15.6x output. **Discrepancy:** earlier note had $0.025 / $0.10 for the paid twin — check the
live OpenRouter page and record the date before RESULTS.md.

## Known limits (from the tutors' "Free API keys menu", 8 Dec 2026 — not yet checked on our dashboards)
- OpenRouter :free models: reported 20 requests/min and 50 requests/day.
- Gemini free tier: limits per project, not per key. Free-tier data may be used to improve Google products.
- Tutors saw 503s from Gemini 4 Hydrogen before it worked in Pi.

## Live price check — 12 Dec 2026 (openrouter.ai/nvidia/nemotron-3.5-lightning)

"Standard-variant prices for nvidia/nemotron-3.5-lightning, per provider" (per 1M tokens, input / output):

| Provider | Input | Output |
|---|---|---|
| Darkbloom | $0.02 | $0.096 |
| Fireworks Spot | $0.025 | $0.10 |
| ModelRun | $0.05 | $0.16 |
| CoreWeave | $0.05 | $0.16 |
| Fireworks | $0.05 | $0.20 |
| DeepInfra | $0.06 | $0.16 |

- Our policy.json reference price ($0.05 / $0.16) = ModelRun / CoreWeave. The older note ($0.025 / $0.10) = Fireworks Spot. So both were real; the price depends on which provider OpenRouter routes to.
- Cache-read price: not shown in the fetched page text. The `:free` variant is not listed on the page.
- Pool gap at the cheapest provider: strong $0.30 / $2.50 vs $0.02 / $0.096 = 15x input, 26x output; at the dearest: 5x input, 12.5x output. The >=3x rule holds either way.
- The Gemini price was not re-checked live today (it is not on OpenRouter's models list); it stays as Pi 1.8.0's list.
