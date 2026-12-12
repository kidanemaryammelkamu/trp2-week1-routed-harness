#!/usr/bin/env bash
# One command after the last run: copy every config's outputs into the repo and recompute all figures.
# Usage: bash scripts/finalize.sh
set -e
REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"
for C in A Best B; do bash scripts/collect_runs.sh "$C" || echo "($C: nothing to collect yet)"; done
node scripts/compute_results.mjs > /dev/null
node scripts/check_predictions.mjs
echo; cat results/summary.md
