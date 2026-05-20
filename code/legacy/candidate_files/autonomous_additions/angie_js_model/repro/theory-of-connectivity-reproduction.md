# Theory of Connectivity Reproduction Notes

This directory captures a reproducible Minneapolis run with the journal/default parameters from the legacy ANGIE model:

- `delta = 0.68`
- `rounds = 45`
- `unitedgecost = 320`
- `unitbenefit = 1.4`

Run command:

```bash
$STREET_JS_ROOT/tools/node/current/bin/node \
  tools/reproduce_minneapolis_article.mjs \
  --seed 2026
```

Saved output:

- `repro/minneapolis-article-seed-2026.json`

Final-round metrics for seed `2026`:

- connected nodes: `82`
- simulated links: `124`
- meshedness: `0.0975609756097561`
- average degree: `3.024390243902439`
- overlap with actual skyway links: `71` of `73`
- skyway match (precision): `57.2581%`
- skyway coverage (recall): `97.2603%`

Notes:

- The Minneapolis mode uses candidate links from `minneapolis-complete-link.csv` and grows from an empty simulated network.
- Distances are normalized to NetLogo-like world units for decision/cost calculations (to match original model behavior) while display/export coordinates remain in GMNS geometry units.
