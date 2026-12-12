#!/usr/bin/env bash
# Copy the held-out run outputs from the Harbor work folder into the repo.
#   runs/<CONFIG>/<task-id>/   result.json, reward.txt, receipt.json
#   traces/<CONFIG>/<task-id>.trace.jsonl   the router's decision records
# Usage: bash scripts/collect_runs.sh A|B|Best
# Only ids listed in HELDOUT.md are copied. If a task was run more than once
# (e.g. a rerun after a setup/network failure), the LATEST finished trial is used
# and every trial found is listed in runs/<CONFIG>/<task-id>/trials.txt.
set -euo pipefail
CONFIG="${1:?usage: collect_runs.sh A|B|Best}"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
if [ -n "${HARBOR_WORK:-}" ]; then WORK="$HARBOR_WORK"
elif [ -d /mnt/d/harbor-work ]; then WORK=/mnt/d/harbor-work
else WORK=/d/harbor-work; fi
JOBS="$WORK/heldout-$CONFIG/jobs"
[ -d "$JOBS" ] || { echo "no jobs folder: $JOBS"; exit 1; }

IDS=$(grep -oE '^> [0-9]+\. [A-Za-z0-9_.-]+' "$REPO/HELDOUT.md" | awk '{print $3}' | tr -d ':')
for ID in $IDS; do
  # trial folders whose result.json names this task
  TRIALS=$(grep -l "\"task_name\": \"swe-rebench/$ID\"" "$JOBS"/*/*/result.json 2>/dev/null | xargs -r -n1 dirname | sort || true)
  if [ -z "$TRIALS" ]; then echo "$ID: not run yet"; continue; fi
  # Prefer the latest trial where Pi really ran (router trace exists); setup failures have no trace.
  LAST=""
  for T in $TRIALS; do [ -f "$T/agent/router/trace.jsonl" ] && LAST="$T"; done
  [ -z "$LAST" ] && LAST=$(echo "$TRIALS" | tail -1)
  OUT="$REPO/runs/$CONFIG/$ID"; rm -rf "$OUT"; rm -f "$REPO/traces/$CONFIG/$ID.trace.jsonl"
  mkdir -p "$OUT" "$REPO/traces/$CONFIG"
  echo "$TRIALS" | sed "s|$WORK/||" > "$OUT/trials.txt"
  cp "$LAST/result.json" "$OUT/result.json"
  [ -f "$LAST/verifier/reward.txt" ] && cp "$LAST/verifier/reward.txt" "$OUT/reward.txt"
  [ -f "$LAST/agent/router/receipt.json" ] && cp "$LAST/agent/router/receipt.json" "$OUT/receipt.json"
  if [ -f "$LAST/agent/router/trace.jsonl" ]; then
    cp "$LAST/agent/router/trace.jsonl" "$REPO/traces/$CONFIG/$ID.trace.jsonl"
  else
    echo "$ID: WARNING no router trace in $LAST"
  fi
  echo "$ID: copied from ${LAST#$WORK/}"
done

# Safety: refuse to leave anything that looks like an API key in the copied files.
if grep -rlE 'AIza[0-9A-Za-z_-]{30,}|sk-or-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{32,}' "$REPO/runs/$CONFIG" "$REPO/traces/$CONFIG" 2>/dev/null; then
  echo "STOP: a key-like string was found in the files above. Do not commit."; exit 2
fi
echo "key scan: clean"
