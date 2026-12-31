# proofreel

A new year gift for indie founders.

Your coding agent changed the site. proofreel maps the pages, drives them with Playwright, and brings back before/after video before you merge.

Works on a Next.js app (dev server or static export) and on a plain folder of HTML.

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

`init` copies the skill into whichever of these folders already exist:

- `.cursor/skills/proofreel`
- `.claude/skills/proofreel`
- `.opencode/skills/proofreel`
- `.agents/skills/proofreel`

If none exist, it creates all four. Pass `--all` to install every layout anyway.

## 30-second usage

```bash
node .cursor/skills/proofreel/scripts/main.mjs map
node .cursor/skills/proofreel/scripts/main.mjs run
node .cursor/skills/proofreel/scripts/main.mjs prove --base main
```

Use the skill path that landed in your repo. `map` writes `.proofreel/feature-map.yaml`. `run` records the current site. `prove` checks out `main` in a temporary worktree, records base and change, and writes a short `report.md` you can paste into the PR.

Already running, or easier to name the folder?

```bash
node .cursor/skills/proofreel/scripts/main.mjs run --url http://127.0.0.1:3000
node .cursor/skills/proofreel/scripts/main.mjs run --dir out
node .cursor/skills/proofreel/scripts/main.mjs prove --before-dir ../site-before --after-dir .
```

## What it checks

- the journey reaches the page and the mapped heading or text is there
- console errors and page crashes
- failed same-origin requests
- broken images
- sideways overflow on a 390×844 phone viewport
- a designed 404, when the site has one

Each journey gets a desktop video and a mobile video. If video capture fails, proofreel keeps full-page screenshots.

Playwright is the only runtime dependency. ffmpeg is optional and used to write mp4 files and the side-by-side proof.

## Try the example

```bash
git clone https://github.com/ardakaano/proofreel.git
cd proofreel
npm install
node ./bin/proofreel.mjs prove --cwd examples --before-dir static-bug --after-dir static --map demo-map.yaml
```

`examples/next-static` is a tiny Next.js export if you want to see auto-detect build `out/` and crawl `app/`.

## Credits

The idea of a project-local verification skill plus a feature map was inspired by [@poteto's verification-skill-example](https://github.com/poteto/verification-skill-example). No code or text from that repository is included here.

## License

MIT. Copyright 2026 Arda Kaan Özcan.
