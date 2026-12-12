#!/usr/bin/env bash
# Run one configuration on every held-out task in HELDOUT.md, one task at a time.
# Usage: scripts/run_config.sh <A|B|Best>
REPO="$(cd "$(dirname "$0")/.." && pwd)"
for TASK in $(grep -oE '^> [0-9]+\. [A-Za-z0-9_.-]+' "$REPO/HELDOUT.md" | awk '{print $3}' | tr -d ':'); do
  bash "$REPO/scripts/harbor_run.sh" "$1" "$TASK"
done
echo "ALL $1 DONE $(date)"
