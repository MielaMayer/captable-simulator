# Down rounds → senior attrition: cohort study

**Status: NOT YET RUN.** This folder is the executable scaffolding for the study
pre-registered in the simulator's Attrition tab. Nothing here is a finding.

## Pre-registered prediction

Senior (VP+ / functional-head) 12-month departure hazard ratio of **2.5–3×**
following a **≥40% priced down round**, versus matched controls, concentrated in
sales and engineering leadership. If the ratio comes back near 1.3×, the central
Speedstrapping argument is materially weaker than currently stated, and we say so.

## Method

1. **Treatment cohort** — companies with an identifiable, publicly reported
   *priced* down round of ≥40%, 2022–2025. Internal 409A cuts and secondary-market
   marks do NOT qualify (no public event employees can anchor on — flagged
   separately in `cohort_candidates.csv`).
2. **Control cohort** — same sector, stage and vintage, flat or up rounds over
   the same window. One control per treatment, matched before any outcome data
   is collected.
3. **Measurement** — for each company, identify senior functional leadership
   (head of sales, head of engineering, VP+ and above) in seat at T0 (round
   announcement) from LinkedIn, then record whether each person left by T+6 and
   T+12 months, from their profile's stated end dates. Use `people_template.csv`.
   Aggregate headcount is deliberately not used — layoffs confound it.
4. **Analysis** — departure rates by tier and function, treatment vs control;
   hazard ratio at 12 months with a simple bootstrap CI. `analyze.py` runs
   against the filled-in `people_template.csv`.

## Known limitations (stated up front)

- Profile data records that someone left, not why.
- Down rounds are not random; matching helps, does not solve selection.
- Profile updates lag by weeks; measure at least 3 months after T+12.
- Departures around a down round may be terminations, not resignations.

## What's needed to run it

- LinkedIn access (logged-in browsing; ~10–20 senior profiles per company,
  ~60 treatment + 60 control companies for a defensible result; a ~10+10
  pilot is enough to sanity-check the effect direction first).
- Verification of every row in `cohort_candidates.csv` against its source
  before use — rows marked `verified=no` are candidates only.
