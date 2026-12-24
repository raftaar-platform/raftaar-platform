"""T-028 restore drill: compare counts taken before the dump with the restored copy.

Passes when every table has at least the rows counted before the dump (rows added during the
dump are fine) and no journal in the restored copy is unbalanced. Prints a Markdown summary.
"""

import sys


def read(path: str) -> dict[str, int]:
    out = {}
    with open(path, encoding="utf-8") as f:
        for line in f:
            parts = line.split()
            if len(parts) == 2:
                out[parts[0]] = int(parts[1])
    return out


def main() -> int:
    before, after = read(sys.argv[1]), read(sys.argv[2])
    ok = True
    print("### Restore drill\n\n| Table | Before dump | Restored | |\n|---|---:|---:|---|")
    for name, n in before.items():
        got = after.get(name)
        if name == "unbalanced_journals":
            good = got == 0
        else:
            good = got is not None and got >= n
        ok = ok and good
        print(f"| {name} | {n} | {got if got is not None else 'missing'} | {'OK' if good else 'FAIL'} |")
    print("\n**Backup restores correctly.**" if ok else "\n**Restore drill FAILED.**")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
