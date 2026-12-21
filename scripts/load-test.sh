#!/usr/bin/env bash
# T-151 load test against a THROWAWAY local database (never production).
# Usage: DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres scripts/load-test.sh
# Runs the mixed traffic at 10x the expected peak and fails if any scenario's p95 is over budget.
set -euo pipefail
DB_URL="${DB_URL:?set DB_URL}"
RATE="${RATE:-50}"          # transactions per second = 10 x expected peak of 5/s
SECONDS_RUN="${SECONDS_RUN:-60}"
CLIENTS="${CLIENTS:-20}"
BUDGET_MS="${BUDGET_MS:-150}" # database share of the 300 ms API budget
PGBENCH="${PGBENCH:-pgbench}"   # CI: pgbench from the postgres image
DIR=supabase/load/scenarios
OUT=.load-out
rm -rf "$OUT" && mkdir -p "$OUT"
case "$DB_URL" in *127.0.0.1*|*localhost*) ;; *) echo "Refusing: load tests run only on a local database"; exit 2;; esac

# name@weight, in pgbench script order
SCRIPTS=(track@40 seller_list@20 quote@15 seller_search@10 book@10 hub_list@5)
ARGS=()
for s in "${SCRIPTS[@]}"; do ARGS+=(-f "$DIR/${s%@*}.sql@${s#*@}"); done

echo "Mixed run: ${RATE}/s for ${SECONDS_RUN}s, ${CLIENTS} clients"
$PGBENCH -n -c "$CLIENTS" -j 2 -R "$RATE" -T "$SECONDS_RUN" -l --log-prefix="$OUT/pgbench_log" \
  "${ARGS[@]}" "$DB_URL" > "$OUT/summary.txt" 2> "$OUT/errors.txt" || true
grep -E "number of (transactions|failed)|latency average|tps" "$OUT/summary.txt" || true
if grep -qiE "error|abort" "$OUT/errors.txt"; then echo "pgbench errors:"; grep -iE "error|abort" "$OUT/errors.txt" | sort | uniq -c | sort -rn | head -10; fi

python3 - "$OUT" "$BUDGET_MS" "${SCRIPTS[@]}" <<'PY'
import glob, os, sys
out, budget, names = sys.argv[1], float(sys.argv[2]), [s.split('@')[0] for s in sys.argv[3:]]
lat = {i: [] for i in range(len(names))}
for f in glob.glob(os.path.join(out, 'pgbench_log.*')):
    for line in open(f):
        p = line.split()
        if len(p) >= 6 and p[2].isdigit():
            lat[int(p[3])].append(int(p[2]) / 1000)
def pct(v, q):
    v = sorted(v); return v[min(len(v) - 1, int(q * len(v)))] if v else float('nan')
rows, bad = [], []
for i, n in enumerate(names):
    v = lat[i]; p95 = pct(v, 0.95)
    rows.append(f"| {n} | {len(v)} | {pct(v, 0.5):.1f} | {p95:.1f} | {pct(v, 0.99):.1f} | {'OK' if p95 <= budget else 'OVER'} |")
    if not v or p95 > budget: bad.append(n)
table = "| Scenario | Requests | p50 ms | p95 ms | p99 ms | Budget |\n|---|---|---|---|---|---|\n" + "\n".join(rows)
print(table)
if os.environ.get('GITHUB_STEP_SUMMARY'):
    open(os.environ['GITHUB_STEP_SUMMARY'], 'a').write(f"### Load test (database p95 budget {budget:.0f} ms)\n\n{table}\n")
if bad:
    print('Over budget or no data:', ', '.join(bad)); sys.exit(1)
PY

# Background checks that scan big tables: each must finish well inside their schedule.
psql "$DB_URL" -v ON_ERROR_STOP=1 -qAt <<'SQL'
\timing on
select count(*) from private.slo_checks();
select public.system_status() is not null;
SQL

# Query plan for the seller list, as seller 1 (evidence that the seller index is used).
psql "$DB_URL" -qAt <<'SQL'
begin;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-000000000001","role":"authenticated","aal":"aal1"}', true) \g /dev/null
set local role authenticated;
explain (analyze, costs off, timing off, summary on)
select p.id, p.awb from public.parcels p
where p.seller_id = any (array(select id from public.sellers))
order by p.created_at desc limit 26;
rollback;
SQL
