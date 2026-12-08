#!/usr/bin/env bash
# T-103 (free plan): wait until a named check on this commit finishes; fail unless it passed.
# GitHub Free cannot require checks on a private repo, so the jobs that change production
# (deploy, migrations) wait for the checks themselves.
# Usage: wait-for-check.sh "<check name>" [minutes]
set -euo pipefail
name="$1"; minutes="${2:-25}"
for _ in $(seq 1 $((minutes * 2))); do
  read -r status conclusion < <(gh api "repos/$GITHUB_REPOSITORY/commits/$GITHUB_SHA/check-runs" \
    --jq "[.check_runs[] | select(.name == \"$name\")] | sort_by(.started_at) | last | \"\(.status // \"none\") \(.conclusion // \"none\")\"")
  if [ "$status" = "completed" ]; then
    if [ "$conclusion" = "success" ]; then echo "Check '$name' passed."; exit 0; fi
    echo "::error::Check '$name' finished as $conclusion — stopping."; exit 1
  fi
  sleep 30
done
echo "::error::Check '$name' did not finish in $minutes minutes."; exit 1
