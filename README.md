# proofreel

A new year gift for indie founders.

Your coding agent changed the site. proofreel maps the pages, drives them with Playwright, and brings back before/after video before you merge. If the change broke something that used to work, it says so and exits non-zero.

Works on a Next.js app (dev server or static export) and on a plain folder of HTML.

[![ci](https://github.com/ardakaano/proofreel/actions/workflows/ci.yml/badge.svg)](https://github.com/ardakaano/proofreel/actions/workflows/ci.yml)

![Before and after of a mobile pricing page: broken image and overflow, then the fix](docs/demo.gif)

The clip above is a real proofreel run on `examples/static-bug` versus `examples/static`. The pricing image was missing and the plan cards spilled off a phone screen. After the fix, both checks pass. MP4: [docs/demo.mp4](docs/demo.mp4).

## Install

From the site repo:

```bash
npx --yes github:ardakaano/proofreel init
```

Or:

```bash
curl -fsSL https://raw.githubusercontent.com/ardakaano/proofreel/main/install.sh | sh
```

`init` copies the skill into `.agents/skills/proofreel`. If the repo already has a skill folder
(`.claude/skills`, `.cursor/skills`, `.opencode/skills`), it uses that one instead. Pass
`--claude`, `--cursor`, `--opencode`, `--agents` to pick one, or `--all` to install every layout.

Pin a ref with `PROOFREEL_REF`:

```bash
PROOFREEL_REF=v0.2.0 curl -fsSL https://raw.githubusercontent.com/ardakaano/proofreel/v0.2.0/install.sh | sh
```

## 30-second usage

```bash
node .agents/skills/proofreel/scripts/main.mjs map
node .agents/skills/proofreel/scripts/main.mjs run
node .agents/skills/proofreel/scripts/main.mjs prove --base main
```

Use the skill path that landed in your repo. `map` writes `.proofreel/feature-map.yaml`. `run`
records the current site. `prove` checks out `main` in a temporary worktree, records base and
change, and writes a short `report.md` you can paste into the PR.

Already running, or easier to name the folder?

```bash
node .agents/skills/proofreel/scripts/main.mjs run --url http://127.0.0.1:3000
node .agents/skills/proofreel/scripts/main.mjs run --dir out
node .agents/skills/proofreel/scripts/main.mjs prove --before-dir ../site-before --after-dir .
```

Add `--headed` to watch the browser while it records.

## What it checks

- the journey reaches the page and the mapped heading or text is there
- console errors and page crashes
- failed same-origin requests
- broken images
- sideways overflow on a 390×844 phone viewport
- a designed 404, when the site has one

Each journey gets a desktop video and a mobile video. If video capture fails, proofreel keeps full-page screenshots.

Playwright is the only runtime dependency. ffmpeg is optional and used to write mp4 files and the side-by-side proof.

## Reading the report

Every journey lands in one of five states, and the report leads with the worst one:

- `REGRESSION`: the journey passed before and fails now. The report lists each new failure and the command exits `2`.
- `FIXED`: the journey failed before and passes now.
- `unchanged`, `still failing`: failing on both sides, so nothing got worse.
- `pass`: clean on both sides.

```
| Journey | Before | After | Status |
| --- | --- | --- | --- |
| pricing | pass | 1 issues, first: mobile: broken images: /missing-shot.svg | REGRESSION |
```

Exit codes: `0` clean, `1` failing but not new, `2` new failure introduced. `report.md` also records
the commit, the base ref, whether the tree was dirty, the run duration, and versions.

## Try the example

```bash
git clone https://github.com/ardakaano/proofreel.git
cd proofreel
npm install
node ./bin/proofreel.mjs prove --cwd examples --before-dir static-bug --after-dir static --map demo-map.yaml
```

Reverse the two folders to see a regression and exit code 2:

```bash
node ./bin/proofreel.mjs prove --cwd examples --before-dir static --after-dir static-bug --map demo-map.yaml
```

`examples/next-static` is a tiny Next.js export if you want to see auto-detect build `out/` and crawl `app/`.

## Tests

```bash
npm test          # unit tests plus the end-to-end run on the bundled fixtures
npm run test:e2e  # only the browser runs
```

The unit tests cover the YAML round trip, site detection, the install targets, and the
before/after status logic. The end-to-end tests drive the two bundled fixtures through a real
Chromium: one proves a fix (exit 0), one reproduces a regression (exit 2).

## Credits

The idea of a project-local verification skill plus a feature map was inspired by [@poteto's verification-skill-example](https://github.com/poteto/verification-skill-example). No code or text from that repository is included here.

## License

MIT. Copyright 2026 Arda Kaan Özcan.
