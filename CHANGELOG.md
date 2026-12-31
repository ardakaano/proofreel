# Changelog

## 0.2.0

- `prove` now separates a regression from a pre-existing failure. Journeys are labelled
  `REGRESSION`, `FIXED`, `still failing`, `unchanged` or `pass`, the report lists new failures
  first, and the command exits `2` when the change introduced one.
- `report.md` records the commit, base ref, dirty state, run duration and versions, so a proof
  file can be traced back to the change it describes.
- Issue text in the report drops the local server origin and is capped per table cell; the full
  list sits in its own section.
- `init` installs into the vendor-neutral `.agents/skills/proofreel` by default instead of
  creating four agent folders. Existing `.claude`, `.cursor` or `.opencode` skill folders are
  still detected, and `--all` installs every layout.
- Added unit tests (YAML round trip, site detection, install targets, status logic, report
  output) and an end-to-end test that runs both bundled fixtures through Chromium and asserts
  exit code `0` for the fix and `2` for the regression.
- Added GitHub Actions CI on Node 20 and 22, including a regression must exit 2 check.
- `install.sh` prints what it does, accepts `PROOFREEL_REF` to pin a tag, and checks for node.
- `package.json`: repository, homepage, bugs, keywords, author, `npm test` scripts.

## 0.1.0

- First release: `init`, `doctor`, `map`, `run`, `prove`, `serve`.
