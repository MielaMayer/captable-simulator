#!/usr/bin/env python3
"""Departure-rate analysis for the down-round attrition study.

Reads people_template.csv (one row per senior person in seat at T0) and prints
12-month departure rates by cohort, function and tier, plus the hazard ratio
with a bootstrap CI. Standard library only.
"""
import csv
import random
import sys
from collections import defaultdict

PATH = sys.argv[1] if len(sys.argv) > 1 else 'people_template.csv'


def load(path):
    rows = [r for r in csv.DictReader(open(path))
            if r['in_seat_at_t0'].strip().lower() == 'yes'
            and r['company'] != 'ExampleCo']
    if not rows:
        sys.exit('No real data rows yet — fill in people_template.csv first.')
    return rows


def rate(rows, key='left_by_t12'):
    left = sum(1 for r in rows if r[key].strip().lower() == 'yes')
    return left / len(rows), left, len(rows)


def main():
    rows = load(PATH)
    by_cohort = defaultdict(list)
    for r in rows:
        by_cohort[r['cohort'].strip().lower()].append(r)
    t, c = by_cohort.get('treatment', []), by_cohort.get('control', [])
    if not t or not c:
        sys.exit('Need both treatment and control rows.')

    rt, lt, nt = rate(t)
    rc, lc, nc = rate(c)
    print(f'treatment: {lt}/{nt} left by T+12 ({rt:.1%})')
    print(f'control:   {lc}/{nc} left by T+12 ({rc:.1%})')
    hr = rt / rc if rc else float('inf')
    print(f'hazard ratio (12mo, crude): {hr:.2f}x')

    # bootstrap CI
    random.seed(0)
    hrs = []
    for _ in range(5000):
        st = [random.choice(t) for _ in t]
        sc = [random.choice(c) for _ in c]
        a = rate(st)[0]
        b = rate(sc)[0]
        if b:
            hrs.append(a / b)
    hrs.sort()
    lo, hi = hrs[int(0.025 * len(hrs))], hrs[int(0.975 * len(hrs))]
    print(f'bootstrap 95% CI: {lo:.2f}x – {hi:.2f}x')

    print('\nby function (treatment):')
    by_fn = defaultdict(list)
    for r in t:
        by_fn[r['function'].strip().lower()].append(r)
    for fn, rs in sorted(by_fn.items()):
        fr, fl, fn_n = rate(rs)
        print(f'  {fn}: {fl}/{fn_n} ({fr:.1%})')

    print('\nPre-registered prediction: 2.5–3.0x. Near 1.3x weakens the '
          'central Speedstrapping argument — report it either way.')


if __name__ == '__main__':
    main()
