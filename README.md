# Copperline router — a model-routing plugin for Pi

A plugin for the Pi coding agent (`@earendil-works/pi-coding-agent`) that decides, call by call, which model
handles the next request: a **strong** model for planning and hard moments, a **cheap** model for routine work.
It is tested on the five held-out SWE-rebench tasks in [HELDOUT.md](HELDOUT.md), run through Harbor, in three
configurations: **A** (strong model only), **B** (cheap model only) and **Best** (routed).

- Rules in plain words: [POLICY.md](POLICY.md) · How it works: [DESIGN.md](DESIGN.md)
- Results: [RESULTS.md](RESULTS.md) · What went wrong: [FAILURES.md](FAILURES.md) · Claims: [CLAIMS.md](CLAIMS.md) · Gaps: [KNOWN_GAPS.md](KNOWN_GAPS.md)

## Versions (pinned)

| Component | Version |
|---|---|
| Pi (`@earendil-works/pi-coding-agent`) | 1.8.0 |
| Harbor | 0.28.0 |
| Harbor agent adapter | Harbor's built-in `pi` agent (`harbor/agents/installed/pi.py` in Harbor 0.28.0), run with `--ak version=1.8.0` |
| Dataset | `swe-rebench/swe-rebench-leaderboard` on Harbor |
| Node (in Harbor's task container) | 22, installed by the Harbor adapter |
| Plugin | copperline-router 0.2.0, policy 0.4.0. **Held-out runs used plugin 0.1.0 with policy 0.3.0.** 0.1.1 added receipt fields; 0.2.0 + policy 0.4.0 make the switch estimate (v2) gate the step-down, enforce the cost ceiling and allow step-up only at a cold point (replayed over the held-out traces: 1 decision changes) |

## Model pool

| Tier | Model (Pi provider/id) | List price per 1M tokens, in / out | What we paid |
|---|---|---|---|
| Strong | `google/gemini-3.5-flash-lite` | $0.30 / $2.50 | $0 (free tier) |
| Cheap | `openrouter/nvidia/nemotron-3.5-lightning:free` | $0.05 / $0.16 (paid twin) | $0 (free tier) |

Two providers; the strong model costs 6× (input) and 15.6× (output) the cheap one at list prices.
Prices are from Pi 1.8.0's built-in model list (checked 11 Dec 2026); see [notes/MODEL_POOL.md](notes/MODEL_POOL.md).
Because we used free tiers, results report **actual spend $0** and a **reference cost** at list prices.

## Install

The plugin is one folder. Pi loads every extension folder in `<agent-dir>/extensions/`:

```bash
mkdir -p ~/.pi/agent/extensions
cp -r pi-agent/extensions/copperline-router ~/.pi/agent/extensions/
```

Then choose the virtual model `copperline/auto` (for example `pi --model copperline/auto`).
Only run Pi inside a container: it has no permission prompts.

## Run

One configuration on all five held-out tasks (one task at a time), from WSL/Linux with Docker and Harbor 0.28.0:

```bash
cp .env.example .env        # then put GEMINI_API_KEY and OPENROUTER_API_KEY in .env
bash scripts/run_config.sh A      # or B, or Best
```

One task: `bash scripts/harbor_run.sh Best <task-id>`. Results land in `~/harbor-work/heldout-<config>/jobs/`
(set `HARBOR_WORK` to change it). If Harbor fails before Pi starts (network, setup), the script retries up to 3 times;
no model call is made in a failed setup.

## From runs to results

```bash
bash scripts/collect_runs.sh A          # copy outputs to runs/A/ and traces/A/ (also B, Best); scans for keys
node scripts/compute_results.mjs        # every RESULTS.md figure -> results/summary.md and summary.json
node scripts/check_predictions.mjs      # PREDICTIONS.md rules vs all traces -> results/predictions_check.json
node scripts/replay_policy.mjs          # current policy.json vs every recorded Best decision -> results/policy_replay.json
node scripts/estimate_check.mjs         # stay-cost estimate v1 vs v2 vs reported usage -> results/estimate_check.json
```

## Controls

| What | How |
|---|---|
| Switch routing off | `COPPERLINE_ROUTER_OFF=1`, or `/route off` inside Pi (always uses the start model) |
| See what the router did | `/route` inside Pi; `receipt.json` and `trace.jsonl` in the trace folder |
| Pin one model (configs A/B) | `COPPERLINE_PIN=strong` or `COPPERLINE_PIN=cheap` |
| Swap the engine | `COPPERLINE_ENGINE=rules` (default) or `COPPERLINE_ENGINE=score` |
| Trace folder | `COPPERLINE_TRACE_DIR` (in Harbor: `/logs/agent/router`) |

## Tests

```bash
node --test tests/core.test.ts     # Node 24; no model calls
```

## Repository layout

| Path | What it holds |
|---|---|
| `pi-agent/extensions/copperline-router/` | The plugin: `core.ts` (engines, policy, switch cost, pacing), `index.ts` (Pi hooks, traces, `/route`, receipt), `policy.json` |
| `scripts/` | Harbor run scripts, and the scripts that turn runs into results |
| `tests/` | Unit tests |
| `runs/`, `traces/` | Held-out run outputs (`result.json`, `reward.txt`, `receipt.json`) and decision records (`*.trace.jsonl`) |
| `results/` | Script output: `summary.md`, `summary.json`, `predictions_check.json` |
| `experiments/` | Practice runs (not held-out), kept as evidence of what we observed |
| `interim/`, `PREDICTIONS.md` | Interim submission (Sim Hours world and scenarios); `PREDICTIONS.md` is frozen at tag `interim-submission` |
| `notes/` | Working notes and evidence (prices, limits, tutor answers) |

## Safety

Pi runs only inside Docker containers (Harbor's task container, or our own image for local tests).
Only the two model API keys go into the container. Keys live in `.env`, which is never committed; see `.env.example`.

## Credits

- **Pi** and its example `examples/extensions/jev-router.ts` (Pi 1.8.0): our plugin follows its pattern
  — a virtual model whose `route()` keeps a phase in router state and switches strong → cheap once, after the
  first successful edit. No code was copied; the file is our own.
- **Mine:** the policy file and its rules (floors, step-up/step-down, no-switch, cap), both engines, the
  switch-cost estimator, request and token pacing, pinned A/B modes, JSONL traces, `/route`, the receipt, the
  run scripts and the tests.
- **Harbor** (run harness and Pi adapter) and the **SWE-rebench** dataset.
