# angie-js

Browser-local JavaScript port of ANGIE (network growth), with GMNS interchange and Minneapolis skyway baseline support.

## User guide

- See [`USER_GUIDE.md`](./USER_GUIDE.md) for scenario setup, stepping controls, and GMNS workflows.

## Run locally

1. Open `web/index.html` in a browser.
2. Click `Setup` (or load a Minneapolis preset in the control panel).
3. Use:
   - `Start` for continuous run,
   - `← Node` / `Node →` for decision-level backward/forward stepping,
   - `← Round` / `Round →` for round-level backward/forward stepping.

No backend or local server is required.

## Implemented

- Grid-city scenarios:
  - Single-center grid-like city
  - Two-center grid-like city
  - Four-center grid-like city
  - Nine-center grid-like city
- Minneapolis skyway mode:
  - Journal defaults button (`delta=0.68`, `rounds=45`, `unitedgecost=320`, `unitbenefit=1.4`)
  - Article baseline loader:
    - Nodes from Minneapolis GMNS
    - Candidate links from complete downtown network
    - Growth from empty simulated links
    - Match/coverage monitors versus actual skyway links
- GMNS import/export:
  - Node-only load mode (recommended for growth)
  - Seeded node+link load mode (continue from existing network)
  - Export current network to GMNS `node.csv` + `link.csv`
- HiDPI monitor and chart rendering (crisp trend/histogram canvases).

## Minneapolis data pipeline

- DBF -> GMNS conversion:
  - `tools/convert_minneapolis_to_gmns.py`
- GMNS embedding for no-server browser use:
  - `tools/embed_minneapolis_gmns.py`
  - output: `web/minneapolis-gmns-data.js`

Regenerate:

```bash
python3 tools/convert_minneapolis_to_gmns.py --network skyways
python3 tools/convert_minneapolis_to_gmns.py --network complete
python3 tools/embed_minneapolis_gmns.py
```

## Reproducibility

- Reproduction runner:
  - `tools/reproduce_minneapolis_article.mjs`
- Reproduction notes and recorded output:
  - `repro/theory-of-connectivity-reproduction.md`
  - `repro/minneapolis-article-seed-2026.json`
