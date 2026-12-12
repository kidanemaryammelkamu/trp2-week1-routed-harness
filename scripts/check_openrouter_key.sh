#!/usr/bin/env bash
# Check an OpenRouter key's limits WITHOUT a model call and WITHOUT printing the key.
# Usage: bash scripts/check_openrouter_key.sh [FIELD_NAME]   (default OPENROUTER_API_KEY_B)
# Prints OpenRouter's /api/v1/key answer: free-tier flag, credit limit, usage, rate limit.
FIELD="${1:-OPENROUTER_API_KEY_B}"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
set -a; source <(tr -d '\r' < "$REPO/.env"); set +a
KEY="${!FIELD:-}"
[ -n "$KEY" ] || { echo "$FIELD is empty in .env: paste the key after the = sign and save."; exit 1; }
echo "$FIELD: set (${#KEY} characters)"
curl -s --max-time 20 -H "Authorization: Bearer $KEY" https://openrouter.ai/api/v1/key; echo
