# PREDICTIONS — will each scenario happen in our own runs this week?

Committed at the interim deadline (Wed 9 Dec 2026) and **not edited afterwards**. The final scores these
probabilities against `FAILURES.md` with a Brier score (Brier 1950).

- "Our own runs this week" = every Pi run we make from now to the final submission (Sat 12 Dec): tuning
  runs, held-out runs of A, B and Best, and container tests.
- Each scenario has a **"counts as happened if"** line, so `FAILURES.md` can mark it 1 or 0 from our traces.
- Feature ids (F1…F15) are from `notes/DESIGN_SKETCH.md`. Observations are from
  `experiments/switch-test/out/` (see `interim/SOURCES.md`).

| # | Scenario | Probability | One-line reason |
|---|---|---|---|
| 1 | Lazy reviews on payments (floor silently not applied) | **0.10** | Floors are applied in code after the engine (F4), and SWE-rebench repos rarely have `payments/` or `auth/` paths. |
| 2 | Cache gone cold (prompt start changes every call) | **0.25** | Our plugin never rewrites Pi's request (F2), but we have not checked yet whether Pi or the Harbor adapter puts anything that changes per call near the front of the prompt. |
| 3 | Reruns that never pass (switch on a continuation → 400 thought_signature) | **0.60** | We already saw this 400 ourselves on Gemini; F10 is designed to stop it, but it is not built or tested yet, and other providers are not verified. |
| 4 | The receipts don't add up (provider usage report does not match what our code reads) | **0.20** | Pi normalises usage into `input` / `cacheRead` / `cacheWrite` before our plugin sees it, but we have not checked that every provider in our pool reports cached tokens at all. |

## 1. Lazy reviews on payments — 0.10

**Counts as happened if:** a trace in our runs shows a call where the policy has a floor for the task's
path, but the chosen tier is below that floor.

- **Lowers it:** F4 applies floors in code *after* the engine's answer, so the engine and the task text
  cannot push below them. We plan a small test that loads `policy.yaml` and fails on an unknown key, which
  is exactly the bug in this scenario.
- **Lowers it:** the held-out SWE-rebench tasks are open-source GitHub repos. Paths like `payments/` or
  `auth/` will be rare, so the floor rule will seldom be tested at all.
- **Raises it:** we will change the policy file several times during tuning, and a renamed key fails
  silently unless the test exists. That is why the probability is not near 0.

## 2. Cache gone cold — 0.25

**Counts as happened if:** in one of our runs, a session with three or more calls to the **same model**
shows `cacheRead` = 0 on every call after the first, on a provider that does prefix caching.

- **Lowers it:** F2 means our plugin only *logs* in `before_provider_request` and never changes the front
  of Pi's request outside sub-tasks.
- **Raises it:** we have **not verified** whether Pi's system prompt or the Harbor Pi adapter adds a value
  that changes per call (a date, time or run id) near the start of the prompt.
- **Raises it:** on the free tier we have only one data point: the first call of a session, which is
  always cold (`cacheRead 0`). We do not yet know if our free models cache at all; if they don't, this
  scenario cannot be told apart from "no caching", so we keep the estimate moderate, not high.

## 3. Reruns that never pass — 0.60 (highest)

**Counts as happened if:** any of our runs gets an HTTP 400 "missing thought_signature" (or the same
rejection from another provider) on a call made right after a model switch.

- **Raises it:** **we already observed it** on 9 Dec in both switch methods (`pi.setModel` and a virtual
  model's `route()`): switching on a `continuation` call ended the run with this 400.
- **Lowers it:** F10 ("never switch on a continuation that answers a tool call made by another model")
  is written to stop exactly this, and switches are meant to happen only at `reason: "user"`, after a
  compaction, or at a sub-task boundary (F11b).
- **Raises it:** F10 is not built or tested yet. During tuning we will try switch rules before F10 is in
  place. A step-down after a signal (F8, F9) is the most natural place to forget it. And whether other
  providers in our pool fail the same way is **not verified**.
- **What we predict, and what we don't:** the scenario's root cause is the shared runners resending
  every rejected request 3 times at once, which turns the 400s into a 429 storm. We run one Harbor task
  at a time and add no resend setting, so a storm like that is very unlikely for us. We predict only the
  trigger, the 400 after a switch, because that part comes from our own plugin and we have seen it.

## 4. The receipts don't add up — 0.20

**Counts as happened if:** for a provider in our pool, our traces show `cacheRead` missing or always 0
on calls where our estimator (F5) expected a warm cache, and the cause is the provider's usage report,
not a real cache miss.

- **Lowers it:** in our container test Pi already gave the extension a normalised usage object
  (`input`, `cacheRead`, `cacheWrite`, `output`, `cost`), so our code reads Pi's names, not each
  provider's raw field names.
- **Raises it:** F5 and F12 depend on this usage being right, and F14's receipt shows a cache hit rate
  from it. We have not verified that the free models we plan to use report cached tokens at all, and Pi
  fills `cost` from its own catalog prices (`totalFromProvider: false`), not from the provider's bill.
- **Lowers it:** a field rename by a provider during our three-day window is unlikely in itself; most of
  this probability is "a provider in our pool never reports cached tokens".

## Why the spread

Scenario 3 is the only failure we have already seen happen with our own setup, so it is highest. Scenario
2 depends on something we have not checked (what changes at the start of Pi's prompt), so it is in the
middle. Scenario 4 depends on what our free providers report, which Pi partly smooths over, so it is
a little lower. Scenario 1 needs both a policy bug and a held-out task under a sensitive path, so it is lowest.
