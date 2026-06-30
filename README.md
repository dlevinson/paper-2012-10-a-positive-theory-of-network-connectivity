# A Positive Theory Of Network Connectivity

## License

Author-created code and scripts are licensed under MIT. Repository-created
documentation and derived data are licensed under CC BY 4.0. The paper PDF
under `paper/` and any third-party or legacy source materials retain their
original terms.

## Contribution

This paper supplies microfoundations for the emergence of tree-like and web-like road networks from self-interested landowner decisions. Its simulation shows how accessibility-driven road building can first create branching networks around a center and then increase connectivity as the value of reaching additional parcels grows.

## Bibliographic Information

- Row ID: `paper-2012-10`
- Year: 2012
- Authors: Levinson, Huang
- Venue: EPB 39(2):308-325 (2012)
- DOI/URL: 10.1068/b37094
- Citation: Levinson, Huang. (2012). A Positive Theory Of Network Connectivity. EPB 39(2):308-325 (2012). 10.1068/b37094

## Archive Status

- Corrected pipeline intent: `candidate code package after review`
- Audit upload action: `code_only_candidate`
- Rights status: `likely_clear_with_provenance`
- Controlled access status: `none`
- Human subjects status: `no`
- Asset match status: `code_only_match`
- Audit timestamp: 2026-05-14 07:21:10

## Corrected Data/Code Association

This paper uses the ANGIE network-growth model. The inspected paper text states that the agent model was programmed on the NetLogo platform. The local STREET-JS repository contains both the legacy NetLogo model and the modern JavaScript port.

Source repository: `/Users/dlev2617/Documents/Code/STREET-JS/repos/angie-js`

Git remote: `https://github.com/dlevinson/angie-js.git`

Current commit staged: `a27ca26215bb820052d3d453207c24eb5a33cf1d`

GitHub status: private repository verified by `gh repo view`; unauthenticated browser access returned 404 on 2026-05-14.

## Local Workbench Contents

- `paper/TheoryOfConnectivity.pdf`: reference copy of the paper.
- `candidate_files/autonomous_additions/angie_js_model/`: filtered ANGIE source package.
- `AUTONOMOUS_ADDITIONS_MANIFEST.csv`: per-file source paths and checksums for the staged ANGIE files.
- `AUTONOMOUS_PACKAGE_NOTES.md`: staging notes, exclusions, and remaining release questions.

## Included ANGIE Materials

- `assets/legacy/NetworkGrowth.nlogo`: legacy NetLogo model.
- `web/`: browser-local JavaScript implementation.
- `assets/gmns/`: GMNS Minneapolis sample assets used by the modernized implementation.
- `tools/`: conversion and reproduction scripts.
- `repro/`: reproduction notes and saved seed output.
- `README.md` and `USER_GUIDE.md` from the ANGIE repository.

## Exclusions

- `.git/`, `.DS_Store`, `node_modules/`, `dist/`, and `coverage/` are excluded.
- The duplicate `research papers/TheoryOfConnectivity.pdf` copy from the ANGIE repo is excluded because this package already has the paper reference copy.

## Remaining Work

- Confirm/add an explicit license for public release.
- Decide whether to make `https://github.com/dlevinson/angie-js` public and tag/archive it, or upload this staged package as the paper-specific archive.

Updated: 2026-05-14 07:21:10 AEST

<!-- package-hardening-status:start -->
## Package Hardening Status

Generated: 2026-05-22 07:37:26 AEST

- Pipeline: `UPLOADED`
- Sidecars added/updated: `PACKAGE_STATUS.md`, `PACKAGE_MANIFEST.csv`, `LICENSE_STATUS.md`.
- Public paper-package repositories include `paper/` PDF reference copies by owner decision; publisher takedown requests can be handled later if they arise.
- Final GitHub upload should use the manifest include statuses and the license-status note.
<!-- package-hardening-status:end -->
