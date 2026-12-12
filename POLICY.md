# Copperline routing policy — version 0.3.0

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
| Cost ceiling | $0.60 at list prices | Logged as a warning in the receipt (our real spend is $0 on free tiers) |
| Time target | 30 minutes | A target only: the plugin does not enforce or log it. RESULTS.md reports each task's wall-clock time against it |

These are starting values. They may change after tuning runs; every change bumps the version.

## 3. Floors (the router can never go below these)

If the task touches a file whose path contains **auth, payment, billing, security, crypto, secret or token**,
the strong model is always used. The floor is checked **after** the engine gives its advice, in code.
Nothing written in the task text can switch a floor off.

## 4. When the router steps down (strong → cheap)

After the first file edit that works, the router moves to the cheap model **once**.
Switching throws away the warm prompt cache, so we accept that one planned cache miss and do not switch back and forth.

## 5. When the router steps up (cheap → strong)

Two warning signs:
1. **Two failed commands in a row** (for example, tests or a script exit with an error).
2. **The same file edited 3 times** (the model is going in circles).

On either sign the router moves back to the strong model, **at most once per task**.
Safety guard: if Google rejects the switched request, the router goes back to the cheap model and writes it down.
(Our own test on 9 Dec got an error when switching *into* Gemini in the middle of a run; this case is not verified yet.)

## 6. When the router never switches

- On a retry of a failed request.
- On "too many requests" (HTTP 429): it waits and tries the **same** model again. A rate limit is not the model's fault.
- In the middle of a tool loop, except the planned step-down and step-up above.

## 7. Pacing (staying under free-tier limits)

The router waits between calls:
- at least **4.5 s** between calls to the strong model and **3.5 s** to the cheap one (requests per minute), and
- for the strong model, long enough that the tokens sent in the last 60 s stay under **80% of 250,000** (tokens per minute).

Why: the free tiers allow about 15 (Gemini) and 20 (OpenRouter) requests per minute, and Gemini also limits tokens
per minute. Every call resends the whole conversation (35,000–47,000 tokens once the code is read).
Practice run 1 (11 Dec): 18 calls in 32 s → HTTP 429. Practice run 2 (request pacing only): about 230,000 tokens
in 37 s → HTTP 429 again. Both were practice tasks, not held-out tasks.

## 8. How to switch routing off

Set `COPPERLINE_ROUTER_OFF=1`. The router then always uses the start model, like a normal Pi session,
and writes one trace line saying routing is off.

## Version history

| Version | Date | Change |
|---|---|---|
| 0.1.0 | 11 Dec 2026 | First policy |
| 0.2.0 | 11 Dec 2026 | Added pacing after HTTP 429 in practice runs (tuning, not held-out): requests and tokens per minute |
| 0.3.0 | 11 Dec 2026 | Call cap raised from 40 to 60 for all configurations: practice run 3 (pelita-863, not held-out) used all 40 calls before making any edit. Frozen before the held-out runs started. |
