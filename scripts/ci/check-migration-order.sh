#!/usr/bin/env bash
# Production applies migrations in timestamp order and refuses one older than the newest already
# applied. On a pull request, every new migration must be newer than the newest on main.
set -euo pipefail
base="${1:-origin/main}"
newest=$(git ls-tree --name-only "$base" supabase/migrations/ | sed 's#.*/##' | sort | tail -1 | cut -c1-14)
bad=0
for f in $(git diff --name-only --diff-filter=AR "$base"...HEAD -- supabase/migrations/); do
  ts=$(basename "$f" | cut -c1-14)
  if [[ "$ts" < "$newest" || "$ts" == "$newest" ]]; then
    echo "::error file=$f::Migration $ts is not newer than the newest on main ($newest). Rename it with a fresh date -u +%Y%m%d%H%M%S timestamp."
    bad=1
  fi
done
exit $bad
