import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runMap } from './run.mjs';
import { sideBySide, toGif } from './media.mjs';
import { writeProveReport } from './report.mjs';
import { defaultMapPath, generateMap, writeFeatureMap } from './map.mjs';
import { PACKAGE_ROOT, exists, runCapture, stamp } from './util.mjs';

const MAX_TABLE_CHARS = 160;

export function stripOrigin(text, origin) {
  const value = String(text);
  if (!origin) return value;
  try {
    return value.split(new URL(origin).origin).join('');
  } catch {
    return value;
  }
}

export function viewFor(summary, id, origin) {
  const rows = ((summary && summary.results) || []).filter((item) => item.id === id);
  const failed = rows.filter((item) => item.issues && item.issues.length);
  if (!failed.length) return { text: 'pass', count: 0, issues: [] };
  const issues = failed.flatMap((item) => item.issues.map((issue) => `${item.viewport}: ${stripOrigin(issue, origin)}`));
  const head = issues[0].length > MAX_TABLE_CHARS ? `${issues[0].slice(0, MAX_TABLE_CHARS - 1)}...` : issues[0];
  const text = issues.length === 1 ? head : `${issues.length} issues, first: ${head}`;
  return { text, count: issues.length, issues };
}

export function rowStatus(before, after) {
  if (!before.count && !after.count) return 'pass';
  if (before.count && !after.count) return 'fixed';
  if (!before.count && after.count) return 'regression';
  return before.issues.join('|') === after.issues.join('|') ? 'unchanged' : 'still-failing';
}

export function rowsFor(beforeSummary, afterSummary, origin) {
  const ids = [
    ...new Set([
      ...(((beforeSummary && beforeSummary.results) || [])),
      ...(((afterSummary && afterSummary.results) || [])),
    ].map((item) => item.id)),
  ];
  return ids.map((id) => {
    const before = viewFor(beforeSummary, id, origin);
    const after = viewFor(afterSummary, id, origin);
    return {
      id,
      status: rowStatus(before, after),
      before: before.text,
      after: after.text,
      beforeIssues: before.issues,
      afterIssues: after.issues,
    };
  });
}

export function countRows(rows) {
  const regressions = rows.filter((row) => row.status === 'regression');
  const fixed = rows.filter((row) => row.status === 'fixed');
  const failing = rows.filter((row) => ['regression', 'still-failing', 'unchanged'].includes(row.status));
  return {
    regressions: regressions.length,
    regressionRows: regressions,
    fixed: fixed.length,
    failing: failing.length,
  };
}

async function git(cwd, args) {
  return runCapture('git', args, { cwd });
}

async function metaFor(cwd, base) {
  let version = null;
  try {
    version = JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')).version;
  } catch {
    version = null;
  }
  const head = await git(cwd, ['rev-parse', '--short', 'HEAD']);
  const status = await git(cwd, ['status', '--porcelain']);
  return {
    generatedAt: new Date().toISOString(),
    proofreel: version,
    node: process.versions.node,
    commit: head.code === 0 ? head.stdout.trim() : null,
    base: base || null,
    dirty: status.code === 0 ? status.stdout.trim().length > 0 : null,
  };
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
  const startedAt = Date.now();
  const outDir = overrides.out || path.join(cwd, '.proofreel', 'proofs', stamp());
  fs.mkdirSync(outDir, { recursive: true });

  const mapRoot = overrides.afterDir ? path.resolve(cwd, overrides.afterDir) : cwd;
  let mapFile = overrides.map ? path.resolve(cwd, overrides.map) : defaultMapPath(mapRoot);
  if (!exists(mapFile)) {
    const generated = await generateMap(mapRoot, overrides.afterDir ? { dir: mapRoot } : overrides);
    writeFeatureMap(mapFile, generated);
  }

  const explicitPair = Boolean(overrides.beforeDir || overrides.afterDir || overrides.beforeUrl || overrides.afterUrl);
  const base = explicitPair ? null : (overrides.base || 'HEAD~1');

  let beforeCwd = cwd;
  let afterCwd = cwd;
  let beforeOverrides = { ...overrides };
  let afterOverrides = { ...overrides };
  let worktree = null;

  if (overrides.beforeUrl || overrides.afterUrl) {
    beforeOverrides = { ...overrides, url: overrides.beforeUrl || overrides.url };
    afterOverrides = { ...overrides, url: overrides.afterUrl || overrides.url };
  } else if (explicitPair) {
    beforeCwd = path.resolve(cwd, overrides.beforeDir || '.');
    afterCwd = path.resolve(cwd, overrides.afterDir || '.');
    beforeOverrides = { dir: beforeCwd };
    afterOverrides = { dir: afterCwd };
  } else {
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

    const origin = after.summary.url || before.summary.url;
    const rows = rowsFor(before.summary, after.summary, origin);
    const counts = countRows(rows);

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
    const changed = rows.find((row) => row.status === 'fixed');
    const heroName = changed ? `${changed.id}-mobile.mp4` : null;
    const hero = (heroName && side.find((file) => file.endsWith(heroName)))
      || side.find((file) => file.includes('mobile'))
      || side[0];
    if (hero) gif = await toGif(hero, path.join(outDir, 'side-by-side', 'proof.gif'));

    const meta = await metaFor(cwd, base);
    meta.durationMs = Date.now() - startedAt;

    const payload = {
      beforeFailed: before.summary.failed,
      afterFailed: after.summary.failed,
      regressions: counts.regressions,
      fixed: counts.fixed,
      failing: counts.failing,
      rows,
      sideBySide: side,
      gif,
      meta,
    };
    const report = writeProveReport(outDir, payload);
    fs.writeFileSync(
      path.join(outDir, 'proof.json'),
      `${JSON.stringify({ meta, before: before.summary, after: after.summary, rows, regressions: counts.regressions, fixed: counts.fixed }, null, 2)}\n`,
    );
    return { outDir, report, payload, before, after };
  } finally {
    if (worktree) await removeWorktree(cwd, worktree);
  }
}
