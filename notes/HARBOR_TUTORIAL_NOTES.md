# Harbor tutorial notes (10 Academy technical tutorial, Thu 10 Dec 2026, ~13:40–13:55 EAT)

Copied from the screenshots of the tutor's live demo. **Seen in the demo, not yet run on our machine.**
Field names that were blurry on the slide are marked (not verified).

## What a SWE-rebench task is
- **Issue:** a real GitHub issue; the only prompt the agent gets.
- **Environment:** the repo just before the real fix, in its own Docker image.
- **Tests:** the repo's own tests, hidden from the agent until it finishes.
  - fail-to-pass: failed before the fix, must pass now (bug is fixed)
  - pass-to-pass: passed before, must still pass (nothing else broke)
- **Reward is binary:** 1 if every test passes, otherwise 0. Resolved rate = average reward.

## Commands shown in the demo (run in WSL: paths like /mnt/c/Users/...)
1. Load the OpenRouter key into the shell (key kept in a file, not typed):
   `set -a; . ~/.config/openrouter.env; set +a`
2. **Oracle first** (the reference fix; checks the task works and downloads the image):
   ```
   harbor run -d swe-rebench/swe-rebench-leaderboard \
     -i swe-rebench/ASPP__pelita-863 \
     -a oracle
   ```
   Demo result: reward 1.0, runtime 46 s.
3. **Pi with a real model:**
   ```
   harbor run -d swe-rebench/swe-rebench-leaderboard \
     -i swe-rebench/ASPP__pelita-863 \
     -a pi --ak version=1.8.0 \
     -m openrouter/anthropic/claude-sonnet-5.5 \
     --ae OPENROUTER_API_KEY="$OPENROUTER_API_KEY"
   ```
   Demo result: reward 1.0, runtime 2 min 51 s.
4. **Pi with OUR plugin loaded** (mount the plugin folder into the container):
   ```
     ... same as 3, plus:
     --ae PI_CODING_AGENT_DIR=/pi-agent \
     --mounts "[{\"type\":\"bind\",\"source\":\"$PWD/pi-agent\",\"target\":\"/pi-agent\"}]"
   ```
   Demo result: reward 1.0, runtime 3 min 46 s.
5. **Proof the plugin loaded in Harbor** (brief requirement 9):
   `grep -r '"plugin_loaded"' jobs/*/*/agent/`
   Found in `jobs/<job>/<trial>/agent/router/trace.jsonl`:
   `{"type":"plugin_loaded","plugin":"demo-router","version":"0.0.2","policy":"none (demo: never switches)","inHarbor":true,"model":"anthropic/claude-sonnet-5.5"}`
   -> our plugin should write the same kind of first trace line.
6. Several tasks in one run: repeat `-i` (e.g. `-i swe-rebench/ASPP__pelita-863 -i swe-rebench/pallets__click-3239`).
   (Our rule: one task at a time on this laptop.)
7. **Viewer:** `harbor view jobs` -> open http://127.0.0.1:8080. Shows per run: reward, cost
   (demo: $0.01 and $0.02 per run), tokens split into cached input / uncached input / output,
   timing split into env setup / agent setup / agent execution / verifier, and tabs
   Trajectory, Agent, Verifier, Artifacts, Config, Lock, Log, Exception, Analysis.

## Where the results are
```
jobs/<job>/<trial>/
  result.json   reward, tokens, cost
  config.json   how it was run
  agent/        Pi's log, trajectory (and our plugin's trace)
  verifier/     reward.txt = 1 or 0
```
Fields in result.json (from the slide, blurry, not verified): verifier_result.rewards (1 passed,
0 failed), agent_result input tokens, cache tokens, output tokens, cost in USD, exception_info.

**Cost per passed task = total cost / number of tasks with reward 1.**

## Before you run
- Each task takes 10–30 min, needs Docker with 4 GB memory and about 30 GB of disk.
- Run the oracle first: it downloads the images and finds broken tasks.

## Other slides
- SWE-rebench leaderboard (window 15 May–1 Jul 2026): the top five are within about 2 points of each
  other, at $0.85 to $4.40 per problem. "That price spread is why we route."
- Evidence of contamination: models that had seen a task before passed more often (they remembered
  what the tests require). This is why SWE-rebench uses new tasks.
