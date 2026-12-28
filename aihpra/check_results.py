"""Recalculate two public AIHPRA tables. Python 3.9+, standard library only.

Run python3 check_results.py to read two data files at the pinned GitHub
revision, or pass local paths to transitions.csv and results.json, in order.
No tests of websites or new model runs. The two experiments stay separate.
"""
import argparse
import csv
import io
import json
import math
from pathlib import Path
from urllib.request import urlopen

REVISION = "ed74e26c61e9caf859a2ed847de1d553dd0b0189"
BASE = f"https://raw.githubusercontent.com/harshacreate/AIHPRA/{REVISION}/benchmarks/"
FILES = ("distinction/docker/transitions.csv", "evidence-budget-v1/results.json")


def analyse(transitions, experiment):
    """Use observed outcomes, then reweight saved decisions without refitting."""
    t = transitions
    if len(t) != 45 or len({r["id"] for r in t}) != 45:
        raise ValueError("Expected 45 distinct comparisons")
    unresolved = sum(r["actual"] == "incomparable" for r in t)
    counts = dict(pairs=len(t), decided=len(t) - unresolved,
                  repairs=sum(r["underlying"] == "repair" for r in t),
                  recognized=sum(r["underlying"] == "repair" and r["actual"] == "improved" for r in t),
                  false_repairs=sum(r["underlying"] != "repair" and r["actual"] == "improved" for r in t),
                  unresolved=unresolved)
    if experiment["loss_weights"] != dict(wrong=12, abstain=1, query=0.035):
        raise ValueError("Loss weights differ from the release")

    def loss(method, penalty):
        n = method["n"]
        if n != 200 or method["decided"] + method["abstained"] != n:
            raise ValueError("Unexpected test set size or decision count")
        return ((method["wrong_decisions"] * penalty + method["abstained"]) / n
                + method["mean_query_cost"] * 0.035)

    rows = []
    for seed, result in sorted(experiment["repeated_splits"].items(), key=lambda v: int(v[0])):
        a, b = result["adaptive"], result["trained_static"]
        for method in (a, b):
            if not math.isclose(loss(method, 12), method["mean_loss"], abs_tol=1e-10):
                raise ValueError(f"Saved loss mismatch for split {seed}")
        diff = loss(a, 12) - loss(b, 12)
        rows.append((int(seed), loss(b, 12), loss(a, 12), diff, diff < 0, loss(a, 5) < loss(b, 5)))
    return counts, rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="*", help="Two local data files, or none to use GitHub")
    files = parser.parse_args().files
    if files and len(files) != 2:
        parser.error("Pass both transitions.csv and results.json")
    def read(i):
        if files:
            return Path(files[i]).read_text(encoding="utf-8")
        with urlopen(BASE + FILES[i], timeout=30) as stream:
            return stream.read().decode("utf-8")
    counts, rows = analyse(list(csv.DictReader(io.StringIO(read(0)))), json.loads(read(1)))
    print("Release comparisons:", counts)
    print("Separate synthetic pilot. Negative gap favors adaptive.")
    print("Seed  trained static  adaptive    gap (adaptive minus trained static)")
    for seed, fixed, adaptive, diff, _, _ in rows:
        print(f"{seed:4}  {fixed:14.6f}  {adaptive:8.6f}  {diff:+.6f}")
    for penalty, col in ((12, 4), (5, 5)):
        print(f"Penalty {penalty}: adaptive lower on {sum(row[col] for row in rows)} of {len(rows)} splits")
    print("The splits reuse cases. Penalty 5 is exploratory and keeps the decisions fixed.")


if __name__ == "__main__":
    main()
