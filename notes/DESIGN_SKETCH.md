# Plugin design sketch — "copperline-route" (draft, interim stage)

Built on Pi **1.8.0** (see `notes/PI_RECON.md`). Feature ids (F1…) are referenced by `PREDICTIONS.md`.
Nothing here is measured yet; numbers marked TODO_RUN come from runs later.

## How it hooks into Pi
- **F1 Router as a virtual model.** The plugin registers `copperline/auto` with `pi.registerVirtualModel`; its `route(request, ctx)` runs before **every** request and returns `{ model, thinkingLevel }` (PI_RECON §5). Router state (current tier, counters, last switch time) lives in `state`, which survives compaction. Fallback if needed: `pi.setModel()` (test result: TODO_RUN).
- **F2 Read-only request hooks.** `before_provider_request` is used only to *log* size; the plugin **never rewrites** Pi's request outside sub-tasks (brief rule; PI_RECON §1.3).

## Engines and policy (requirement 1, 2)
- **F3 Engine interface.** `suggest(features) → { model, effort, confidence, reason }`. Engines only advise.
  - **F3a Rules engine (no LLM):** keyword/path rules on the task text + session features (turn count, failed commands, files touched).
  - **F3b Second engine:** a small trained model (logistic regression on session features) **or** a hosted classifier via `ctx.modelRegistry.classify()` — choice TODO (depends on access).
- **F4 Policy file** `policy/policy.yaml` (+ POLICY.md in plain words, versioned): allowed models; cost ceiling per task; latency target; **floors** (e.g. paths under `payments/` or `auth/` → at least the strong tier); step-up, step-down and no-switch rules. **Floors are applied in code after the engine answers**; nothing in the task text can go below a floor.

## Switch cost (requirement 3)
- **F5 Switch-cost estimator.** Before any switch, estimate the next call's cost for **stay** vs **switch**:
  - prefix size from `ctx.getContextUsage()`;
  - cache warm/cold = time since last call vs the model's `promptCache` lifetime (PI_RECON §3), and **cold after a compaction** (`session_compact` event);
  - provider prices: input, cache read, cache write (from a prices file with source + date).
  - stay ≈ prefix × cacheRead price (if warm); switch ≈ prefix × cacheWrite price of the new model.
  - Log the estimate **before**, and the provider-reported `usage` (`input`, `cacheRead`, `cacheWrite`, `output`) **after**.
- **F6 Respect Pi's cache warming.** Read `cache_warming_decision` (`warmCost`, `missCost`) so the estimator knows when Pi kept a cache warm during idle time.
- **F7 Context-window guard.** Never switch to a model whose context window is smaller than the current context + reserve, because Pi would compact before the request (PI_RECON §2.3, virtual-models.md L29).

## Signals and rules (requirement 6)
- **F8 Step-up signals:** (a) a failed command (non-zero exit in `tool_result`), (b) failing tests, (c) the same file edited ≥ N times, (d) invalid tool calls. First failure → stay one more try (cache warm); repeated signal → step up. If the cache is already cold → step up at once. N = TODO (set from tuning runs).
- **F9 Step-down rule:** after a sub-task finishes, or after K turns with no failure signal **and** the cache is cold (idle gap or compaction) → step down one tier.
- **F10 No-switch rules:** never switch on a warm cache unless the estimator says the switch pays back within the expected remaining calls; **a 429 / provider error is not a model failure** (seen in `after_provider_response` / `request.failed`) → no step-up for it; **never switch on a `continuation` that answers a tool call made by another model** — observed: Gemini rejects it with HTTP 400 "missing thought_signature" (PI_RECON §7). Switch points = `reason: "user"`, right after a compaction, or a sub-task boundary.

## Two levels of routing (requirement 4)
- **F11a Between calls:** `route()` per request (context = Pi's normal history; cost = possible cache miss on switch).
- **F11b Sub-tasks:** based on Pi's `subagent` example — a child `pi -p --no-session --model X` process gets a **written spec** (goal, files, what the parent learned, done-criteria) instead of the full history; starts with a cold cache, so it is a cheap moment to pick a cheaper model. Child usage is added with `pi.appendUsage()`.

## Visibility and off switch (requirement 7, 8)
- **F12 Decision record + JSONL trace** (`traces/<task>.jsonl`), one line per decision: time, request reason, engine inputs/output, policy rule fired, floor applied?, stay vs switch estimate, chosen model/effort, then actual usage, and the task outcome at the end.
- **F13 `/route` command:** explains the last decisions in plain words.
- **F14 Receipt** at the end of each task: model mix, cost, cache hit rate, and the **estimated** cost of staying pinned to config A's model (labelled as an estimate).
- **F15 Off switch:** one command (`/route off`, or select a physical model) returns Pi to a single pinned model.

## Known risks (feed the scenarios)
- F7 missing or wrong → switch to a small-window model forces a compaction (extra summary call + cold cache).
- F5 wrong cache lifetime or price → "cheap" switches cost more than staying.
- F3 engine moved by injected task text → only F4 floors protect sensitive paths.
- Provider usage fields wrong or missing → estimate vs actual cannot be checked.
