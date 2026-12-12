# Design — copperline-router (plugin 0.1.0, policy 0.3.0)

## 1. The idea
Copperline pays frontier prices for every Pi call. Most calls in a coding task are routine (read a file, run a
command), but the first ones — understand the issue, find the bug, make the first fix — are the hard part.
So the router **plans on a strong model and continues on a cheap one**, and steps back up only on clear trouble.

## 2. Where it sits in Pi
The plugin registers a **virtual model**, `copperline/auto` (Pi API `pi.registerVirtualModel`, see
`docs/virtual-models.md` in Pi 1.8.0). Before **every** model request Pi calls our `route(request, ctx)`, which
returns the physical model to use. Pi tells us *why* the request is made (`reason`: user, continuation, retry,
direct) and keeps our small **router state** on the session (it survives compaction). We never edit Pi's request
body (`before_provider_request`), so the prompt prefix — and the provider's cache — are not disturbed by us.

### What a switch keeps and what it loses
- **Keeps:** the whole conversation. Pi resends the system prompt, tool list and full history on every call, and
  the plugin does not rewrite any of it. Router state (tier, counters, once-only flags) lives in Pi's session state.
- **Loses 1, the prompt cache:** the new model has never seen this prefix. Proof, Best hermes-webui: call 57 (first
  Nemotron call) `cacheRead 0`, `input 33,709`; call 58 `cacheRead 33,792`, `input 709`.
- **Loses 2, the old model's reasoning:** Pi drops the other model's thinking blocks after a switch, and providers
  format tool calls differently. Gemini requires its own `thought_signature` on earlier tool calls, so switching
  *into* Gemini mid-loop fails: Best copier-2646 call 28 got HTTP 400 and the run ended (section 8).
- **Compaction** rewrites the history, so every model's cache is gone. The plugin listens to `session_compact`,
  writes a `compaction` trace line and prices the next call as cold (`index.ts` lines 30, 123, 172). No compaction
  happened in the held-out runs.
- **Sub-task level (not built):** a child would get a short written spec (issue, files touched, failing commands,
  plan) instead of the full history, starting cold on any model: the cheap moment to switch, with the parent
  session left intact. See KNOWN_GAPS.md.

## 3. One decision, step by step (`core.ts`)
1. **Signals** are read from the conversation: successful edits, failed commands in a row (Pi's bash tool marks a
   non-zero exit as `isError`), edits to the same file, paths touched.
2. An **engine** gives advice: tier + confidence + why. Two engines share one interface (`Engine.advise`):
   - `rules` (default): planning → first successful edit → cheap; on cheap, 2 failed commands in a row or the same
     file edited 3 times → strong.
   - `score`: a tiny hand-weighted logistic formula (no LLM, not trained), p(strong) from the same signals.
   Swap with `COPPERLINE_ENGINE`.
3. The **policy decides** (`decide()`), in this order: call cap → pinned config (A/B) → off switch → no switch on
   retry → engine advice → once-only rules (step down once, step up once: no ping-pong) → **floor last**:
   any touched path containing auth, payment, billing, security, crypto, secret or token forces the strong
   model. The floor runs *after* the engine, so nothing in the task text can lower it. Because the earlier steps
   return first, the floor is not checked for pinned runs, with routing off, or on a retry (POLICY.md §3).
4. The **switch-cost estimate** is logged before the call, and the **actual usage** after it (`message_end`).
   **Held-out runs (policy 0.3.0):** the estimate was made after `decide()` and did not change the choice.
   **From policy 0.4.0** it is made **before** `decide()`: a step-down must pay back within 3 calls (so cache
   warmth now counts: cold cache = switch pays at once), and the cost ceiling is enforced. Replayed over all 208
   held-out Best decisions (`scripts/replay_policy.mjs`): 1 changed (copier call 28: the failed step-up now waits for a cold point). The estimate is now v2 ("the next call looks like the last one": cached part, fresh input and output of the last call); on the same traces its totals are within 7% of reported usage, v1 was 24–73% low (`scripts/estimate_check.mjs`). Not yet run live.
5. **Pacing** waits if needed (section 5), then Pi sends the request.

## 4. Switch economics
Switching model throws away the warm prompt cache: the new model must read the whole prefix at full input price.

v1 (`estimateSwitch`, used in the held-out runs; still used on a task's first call):
```
stay   = prefix × (cache warm ? strong.cacheRead : strong.input)
switch = prefix × (cheap.input + cheap.cacheWrite)
extra  = switch − stay                          (price of the cache miss, paid once)
saving per later call = prefix × (strong.cacheRead − cheap.cacheRead) + out × (strong.output − cheap.output)
break-even calls = extra ÷ saving
```
v2 (`estimateSwitchV2`, plugin 0.2.0): "the next call looks like the last one". From the last call's reported
usage: cached = input + cacheRead + cacheWrite, fresh = input, out = output.
```
stay   = cached × (warm ? cur.cacheRead : cur.input) + fresh × cur.input + out × cur.output
switch = (cached + fresh) × (next.input + next.cacheWrite) + out × next.output
```
On the real switch (Best hermes call 57, from call 56's usage): stay $0.003563, switch $0.002012, so switching
was already cheaper on that call (reported cost of call 57: about $0.0017).
v1 worked example (unit test): prefix 40,000, warm, 1,000 output tokens: stay $0.0012, switch $0.0020, extra $0.0008,
saving $0.00314 per later call, break-even after **1 call**; with a cold cache staying costs $0.012. Each direction is allowed once.
Compaction is treated as a cache reset. The 300-second warm window is an assumption (not verified for either provider).

## 5. Free-tier pacing (found in practice runs, not in the plan)
Practice runs (non-held-out `ASPP__pelita-863`) hit Google HTTP 429 twice: first too many requests (fix: ≥4.5 s
between strong calls, ≥3.5 s cheap), then too many tokens per minute (fix: a 60-s token window under 80% of 250K).
Run 3 had no 429 but hit the 40-call cap before any edit, so the cap became 60. Evidence: `experiments/harbor-practice/`.

## 6. Configurations
All three run the **same plugin** inside Harbor, so pacing, cap and tracing are identical; only routing differs.
A = `COPPERLINE_PIN=strong`, B = `COPPERLINE_PIN=cheap`, Best = routed (`rules` engine). Reasoning effort `low` for all.

## 7. What an engineer sees
- `trace.jsonl`: `plugin_loaded`, one `decision` per call (engine input and output, rule, floor, stay-vs-switch
  estimate, chosen model), `paced`, `usage`, `compaction`, `call_cap_reached`, `receipt`.
- `receipt.json` at the end: calls and tokens per model, reference cost, actual spend $0, switches with reasons, and (from 0.1.1) cache hit rate and a pinned-A cost estimate labelled as an estimate.
- `/route` inside Pi shows the same summary; `/route off` or `COPPERLINE_ROUTER_OFF=1` turns routing off.

## 8. Limits of this design
- Signals are counted from the messages Pi still holds; after compaction older edits are no longer visible.
- **Step-up into Gemini failed in the held-out runs** (see "What a switch loses"); from 0.4.0 it waits for a cold point. The guard (fall back to cheap) only runs on a retry,
  and Pi did not retry the 400, so it never fired. Step-downs (Gemini → Nemotron) worked on all 5 Best tasks.
- Sub-task routing (a second routing level with a written spec) is not built: see KNOWN_GAPS.md.
- The cap stops a run with an error; Harbor then grades whatever the model changed so far.
