---
name: proofreel
description: "Map a Next.js or static site, drive it with Playwright, and prove a change with before/after video before merging. Use when verifying UI work, recording a journey, or writing a PR proof."
---

# proofreel

Prove a site change. Do not merge on a hunch.

This skill works on a Next.js app (dev server or static export) and on a plain folder of HTML. It finds a way to start the site, writes a feature map, records each journey, and writes a short report.

Playwright is the only runtime dependency. ffmpeg is optional; if it is missing, keep the screenshots and the raw video.

## 1. Map

From the site root:

```bash
node .cursor/skills/proofreel/scripts/main.mjs doctor
node .cursor/skills/proofreel/scripts/main.mjs map
```

Use the skill path that exists in this repo (`.cursor/skills`, `.claude/skills`, `.opencode/skills`, or `.agents/skills`).

`map` collects routes from `sitemap.xml`, Next.js `app/` and `pages/` folders, static HTML files, and a same-origin link crawl. It writes `.proofreel/feature-map.yaml`.

Open that file. Each journey lists:

- `path`: the URL
- `reach`: how a person gets there
- `steps`: what Playwright does
- `checks`: what must be true

Add click steps for anything a URL alone cannot prove (menus, forms, theme toggles). Keep journeys short.

If auto-detect is wrong, pass an override:

```bash
node .cursor/skills/proofreel/scripts/main.mjs map --url http://127.0.0.1:3000
node .cursor/skills/proofreel/scripts/main.mjs map --cmd "npm run dev"
node .cursor/skills/proofreel/scripts/main.mjs map --dir out
node .cursor/skills/proofreel/scripts/main.mjs map --mode dev
```

Or put the same keys in `proofreel.config.json`.

## 2. Run

```bash
node .cursor/skills/proofreel/scripts/main.mjs run
```

This starts the site if needed, opens each journey on desktop (1280×720) and mobile (390×844), and records video. If video fails, it still saves a full-page screenshot.

## 3. Record

Leave the videos in `.proofreel/runs/<stamp>/videos/`. Prefer mp4. A proof clip should show the page, the action, and the settled result.

Do not record a stale build. If the site is a Next.js export, rebuild when source changed (`--rebuild` or `--mode static`).

## 4. Assert

A journey fails when any of these happen:

- HTTP status is not the expected status
- a mapped heading, title, text, or selector is missing
- the console logs an error, or the page throws
- a same-origin request fails
- an image is broken
- the mobile layout overflows sideways

A designed 404 journey may return 404. That status is expected there.

## 5. Report

`run` writes `.proofreel/runs/<stamp>/report.md`.

Before merge, compare base and change:

```bash
node .cursor/skills/proofreel/scripts/main.mjs prove --base main
```

`prove` checks out the base in a temporary git worktree, starts base and change on two ports, and writes:

- `.proofreel/proofs/<stamp>/before/`
- `.proofreel/proofs/<stamp>/after/`
- `.proofreel/proofs/<stamp>/side-by-side/`
- `.proofreel/proofs/<stamp>/report.md`

If the two versions are already running, or live in two folders:

```bash
node .cursor/skills/proofreel/scripts/main.mjs prove --before-url http://127.0.0.1:4173 --after-url http://127.0.0.1:4174
node .cursor/skills/proofreel/scripts/main.mjs prove --before-dir ./before --after-dir ./after
```

Paste `report.md` into the PR body. Attach the side-by-side video or the GIF. The after run must pass. The before run is allowed to fail; that is the point of the comparison.

## Start detection

1. `--url` if the site is already up
2. `--cmd` if you name a command
3. `--dir` if you name a folder
4. `proofreel.config.json`
5. Next.js with `output: 'export'`: build, then serve `out/`
6. Next.js otherwise: `npm run dev`
7. `package.json` scripts: `dev`, then `start`, then `preview`, then `serve`
8. `index.html` in the current folder, or in `out/`, `dist/`, `build/`, `public/`

## Cleanup

Stop only the server proofreel started. Leave a server the user already had running. Temporary git worktrees from `prove --base` are removed when the command finishes.
