#!/usr/bin/env bash
# Run ONE SWE-rebench task through Harbor 0.28.0 with Pi 1.8.0 + copperline-router.
# Usage: scripts/harbor_run.sh <A|B|Best> <task-id>
#   A    = pinned strong model, B = pinned cheap model, Best = routed (same plugin, pacing and cap for all three)
# Needs: harbor 0.28.0 on PATH, Docker, and a .env file in the repo root with GEMINI_API_KEY and OPENROUTER_API_KEY.
# Retries only when Pi never started (setup/network failure: no model call was made).
set -u
CONFIG="$1"; TASK="$2"
case "$CONFIG" in A) PIN=strong ;; B) PIN=cheap ;; Best) PIN= ;; *) echo "config must be A, B or Best"; exit 2 ;; esac
REPO="$(cd "$(dirname "$0")/.." && pwd)"
set -a; source <(tr -d '\r' < "$REPO/.env"); set +a   # keys are loaded, never printed
WORK="${HARBOR_WORK:-$HOME/harbor-work}/heldout-$CONFIG"
mkdir -p "$WORK" && cd "$WORK" || exit 1

for attempt in 1 2 3; do
  echo "=== $CONFIG $TASK attempt $attempt $(date) ==="
  STAMP=$(mktemp); sleep 1   # marker file: trials newer than this belong to this attempt
  harbor run -d swe-rebench/swe-rebench-leaderboard \
    -i "swe-rebench/$TASK" \
    -a pi --ak version=1.8.0 --ak reasoning_effort=low \
    --agent-setup-timeout-multiplier 4 \
    -m copperline/auto \
    --ae GEMINI_API_KEY="$GEMINI_API_KEY" \
    --ae OPENROUTER_API_KEY="$OPENROUTER_API_KEY" \
    --ae PI_CODING_AGENT_DIR=/pi-agent \
    --ae COPPERLINE_TRACE_DIR=/logs/agent/router \
    --ae COPPERLINE_PIN="$PIN" \
    --ae npm_config_fetch_retries=6 \
    --ae npm_config_fetch_retry_mintimeout=20000 \
    --ae npm_config_fetch_retry_maxtimeout=120000 \
    --mounts "[{\"type\":\"bind\",\"source\":\"$REPO/pi-agent/extensions\",\"target\":\"/pi-agent/extensions\"}]"
  # Find the trial of THIS task started by THIS attempt. (Bug fixed 12 Dec: if Harbor failed before
  # making a job folder, the old code read the previous task's folder and skipped this task.)
  TRIAL=""
  for d in $(ls -1td jobs/*/*/ 2>/dev/null); do
    if [ "$d" -nt "$STAMP" ] && grep -q "\"name\": \"swe-rebench/$TASK\"" "$d/config.json" 2>/dev/null; then TRIAL="$d"; break; fi
  done
  echo "TRIAL=${TRIAL:-none (Harbor made no trial for this task)}"
  if [ -n "$TRIAL" ] && { [ -f "$TRIAL/agent/pi.txt" ] || [ -f "$TRIAL/agent/router/trace.jsonl" ]; }; then
    echo "REWARD=$(cat "$TRIAL/verifier/reward.txt" 2>/dev/null || echo none)"; break
  fi
  echo "Harbor or setup failed before Pi started (no model call made). Retrying in 30 s..."
  sleep 30
done
