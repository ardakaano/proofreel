import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runMap } from './run.mjs';
import { sideBySide, toGif } from './media.mjs';
import { writeProveReport } from './report.mjs';
import { defaultMapPath, generateMap, writeFeatureMap } from './map.mjs';
import { exists, runCapture, stamp } from './util.mjs';

function issuesFor(summary, id) {
  const rows = summary.results.filter((item) => item.id === id);
  const failed = rows.filter((item) => item.issues.length);
  if (!failed.length) return 'pass';
  return failed.map((item) => `${item.viewport}: ${item.issues[0]}`).join('; ');
}

async function git(cwd, args) {
  return runCapture('git', args, { cwd });
}

async function prepareWorktree(cwd, base) {
  const inside = await git(cwd, ['rev-parse', '--is-inside-work-tree']);
  if (inside.code !== 0) throw new Error('prove --base needs a git checkout');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'proofreel-base-'));
  const added = await git(cwd, ['worktree', 'add', '--detach', dir, base]);
  if (added.code !== 0) {
    fs.rmSync(dir, { recursive: true, force: true });
    throw new Error(added.stderr || `could not create worktree for ${base}`);
  }
  const modules = path.join(cwd, 'node_modules');
  const target = path.join(dir, 'node_modules');
  if (exists(modules) && !exists(target)) fs.symlinkSync(modules, target);
  return dir;
}

async function removeWorktree(cwd, dir) {
  await git(cwd, ['worktree', 'remove', '--force', dir]);
  fs.rmSync(dir, { recursive: true, force: true });
}

export async function proveChange({ cwd, overrides = {} }) {
  const outDir = overrides.out || path.join(cwd, '.proofreel', 'proofs', stamp());
  fs.mkdirSync(outDir, { recursive: true });

  const mapRoot = overrides.afterDir ? path.resolve(cwd, overrides.afterDir) : cwd;
  let mapFile = overrides.map ? path.resolve(cwd, overrides.map) : defaultMapPath(mapRoot);
  if (!exists(mapFile)) {
    const generated = await generateMap(mapRoot, overrides.afterDir ? { dir: mapRoot } : overrides);
    writeFeatureMap(mapFile, generated);
  }

  let beforeCwd = cwd;
  let afterCwd = cwd;
  let beforeOverrides = { ...overrides };
  let afterOverrides = { ...overrides };
  let worktree = null;

  if (overrides.beforeUrl || overrides.afterUrl) {
    beforeOverrides = { ...overrides, url: overrides.beforeUrl || overrides.url };
    afterOverrides = { ...overrides, url: overrides.afterUrl || overrides.url };
  } else if (overrides.beforeDir || overrides.afterDir) {
    beforeCwd = path.resolve(cwd, overrides.beforeDir || '.');
    afterCwd = path.resolve(cwd, overrides.afterDir || '.');
    beforeOverrides = { dir: beforeCwd };
    afterOverrides = { dir: afterCwd };
  } else {
    const base = overrides.base || 'HEAD~1';
    worktree = await prepareWorktree(cwd, base);
    beforeCwd = worktree;
    afterCwd = cwd;
    beforeOverrides = {};
    afterOverrides = { ...overrides };
  }

  try {
    console.log('proofreel: recording before');
    const before = await runMap({
      cwd: beforeCwd,
      overrides: beforeOverrides,
      mapFile,
      outDir: path.join(outDir, 'before'),
    });
    console.log('proofreel: recording after');
    const after = await runMap({
      cwd: afterCwd,
      overrides: afterOverrides,
      mapFile,
      outDir: path.join(outDir, 'after'),
    });

    const ids = [...new Set([...before.summary.results, ...after.summary.results].map((item) => item.id))];
    const rows = ids.map((id) => ({
      id,
      before: issuesFor(before.summary, id),
      after: issuesFor(after.summary, id),
    }));

    const side = [];
    fs.mkdirSync(path.join(outDir, 'side-by-side'), { recursive: true });
    for (const item of after.summary.results) {
      const prev = before.summary.results.find((row) => row.id === item.id && row.viewport === item.viewport);
      if (!prev || !prev.video || !item.video) continue;
      const dest = path.join(outDir, 'side-by-side', `${item.id}-${item.viewport}.mp4`);
      const made = await sideBySide(prev.video, item.video, dest);
      if (made) side.push(made);
    }

    let gif = null;
    const changed = rows.find((row) => row.before !== 'pass' && row.after === 'pass');
    const heroName = changed ? `${changed.id}-mobile.mp4` : null;
    const hero = (heroName && side.find((file) => file.endsWith(heroName)))
      || side.find((file) => file.includes('mobile'))
      || side[0];
    if (hero) gif = await toGif(hero, path.join(outDir, 'side-by-side', 'proof.gif'));

    const payload = {
      beforeFailed: before.summary.failed,
      afterFailed: after.summary.failed,
      rows,
      sideBySide: side,
      gif,
    };
    const report = writeProveReport(outDir, payload);
    fs.writeFileSync(path.join(outDir, 'proof.json'), `${JSON.stringify({ before: before.summary, after: after.summary, rows }, null, 2)}\n`);
    return { outDir, report, payload, before, after };
  } finally {
    if (worktree) await removeWorktree(cwd, worktree);
  }
}
