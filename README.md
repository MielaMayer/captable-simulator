# Cap Table Simulator

A teaching tool for cap table math: what multiple rounds, down rounds, option pools,
anti-dilution ratchets and liquidation preference stacks actually do to founders,
employees and early investors.

Built for Third Sphere / Speedstrapping. Live: https://mielamayer.github.io/captable-simulator/

## Why it exists

Every other cap table tool answers one of two questions — *what do I own now* (Carta,
Pulley) or *what do I get at an exit* (waterfall calculators). This one answers a third:
**how do two different price paths for the same company diverge over time, and who bears
the difference?**

Three things nothing else on the market does:

1. **Two paths side by side across multiple rounds**, differing in exactly one decision.
2. **Option strike prices as a first-class object** — tracked per grant tranche, per date,
   so the tool can tell you "72% of granted options are underwater after this round."
3. **A market-regime toggle**, because founders input a next-round valuation that quietly
   assumes the market goes up.

Plus a non-dilutive capital layer (grants, project debt, revolving development facilities
with dollar recycling, in-kind strategic contributions valued as equity avoided), which
nothing else models because it issues no shares.

## Thesis

Price alone does not punish you. *Needing to re-price* punishes you — and the punishment
arrives as terms, not as valuation.

## Layout

    src/engine.js      pure share-count math, no DOM, node-testable
    src/scenarios.js   17 scenarios, each with 2-5 comparable paths
    src/ui.js          rendering, hand-rolled SVG charts, no dependencies
    src/styles.css     Third Sphere design tokens, light + dark
    src/shell.html     template
    build.js           inlines everything into a single index.html
    test/engine.test.js 80 assertions

## Build and test

    node test/engine.test.js     # 80 assertions
    node build.js                # writes index.html

No dependencies, no build toolchain, no network calls. The published page is one
self-contained file that runs offline.

## Verification

The engine's arithmetic is asserted rather than assumed: priced rounds, all three SAFE
types, pre- vs post-money option pools, both weighted-average anti-dilution formulas plus
full ratchets, participation caps, seniority vs pari passu, pay-to-play, recapitalisations,
and value conservation in the waterfall across ten exit values.

Several tests exist because they caught real errors during the build, including:

- a full ratchet can be **mathematically unsatisfiable** when the down-round pre-money is
  below the protected round's invested capital — which is precisely the moment a down round
  becomes a recapitalisation;
- a **reverse split is percentage-neutral**, so it is not what hurts you in a cram-down —
  the punitive pre-money is;
- at the same nominal number, a **post-money cap is more dilutive to founders than a
  pre-money cap**, and stacked post-money SAFEs add up in a way founders routinely miss.

## Caveats

Directional teaching model, not a substitute for an actual cap table or for legal and tax
advice. Assumptions and limits are listed in the Glossary tab. The attrition module is an
explicit **model with adjustable parameters**, not measured data — the research protocol
that would test it ships alongside it.
