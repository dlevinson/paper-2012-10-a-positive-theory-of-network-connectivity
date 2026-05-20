# ANGIE JS User Guide

ANGIE JS simulates network growth and accessibility, including grid-city and Minneapolis skyway workflows.

## Open the app

1. Open `web/index.html` in a browser.
2. No backend is required.

## Quick start

1. Choose a `Model` scenario.
2. (Optional) set `Random seed` for reproducible runs.
3. Click `Setup`.
4. Click `Start`.
5. Use `Pause` when you want to inspect results.

## Stepping controls

- Decision-level stepping:
  - `<- Node`
  - `Node ->`
- Round-level stepping:
  - `<- Round`
  - `Round ->`
- Keyboard shortcuts:
  - `Left/Right`: node back/forward
  - `Shift+Left/Right`: round back/forward

## Scenario workflows

- Grid scenarios: tune `Grid-size`, `Scale`, `New edge cost`, `w_center`, and `w`.
- Minneapolis scenario:
  - `Apply Journal Defaults` for published baseline values.
  - `Load Minneapolis Article Baseline` to start from empty simulated links.
  - Optional seeded network loaders are also available.

## GMNS interchange

1. Set `Base filename`.
2. Load `node.csv` and `link.csv`.
3. Keep `Node-only load` enabled for growth-from-node-only experiments.
4. Use `Export Node GMNS` and `Export Link GMNS` to save outputs.

## Reading results

- Monitor cards show connectivity and structure (`Connected Nodes`, `Links`, `Meshedness`, `Avg Degree`).
- Minneapolis mode adds `Skyway Match` and `Skyway Coverage`.
- Trend and histogram charts update as the model evolves.
