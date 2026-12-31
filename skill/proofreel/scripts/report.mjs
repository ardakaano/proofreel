import fs from 'node:fs';
import path from 'node:path';

const STATUS_LABEL = {
  pass: 'pass',
  fixed: 'FIXED',
  regression: 'REGRESSION',
  'still-failing': 'still failing',
  unchanged: 'unchanged',
};

function rel(runDir, file) {
  if (!file) return '';
  return path.relative(runDir, file).replace(/\\/g, '/');
}

export function verdictLine(payload, regressions, fixedRows) {
  if (regressions.length) {
    return `New failures: ${regressions.length} journey check(s) broke in this change. Do not merge yet.`;
  }
  if (!payload.afterFailed && fixedRows.length) {
    return `The change looks good: ${fixedRows.length} check(s) fixed and nothing new broke.`;
  }
  if (!payload.afterFailed) {
    return 'Both sides pass on the recorded journeys. The videos show what changed.';
  }
  return `No new failures. ${payload.afterFailed} pre-existing failing check(s) remain.`;
}

export function writeRunReport(runDir, summary, map) {
  const lines = [];
  lines.push('# proofreel report');
  lines.push('');
  lines.push(`Result: **${summary.failed ? 'fail' : 'pass'}**`);
  lines.push(`URL: ${summary.url}`);
  lines.push(`Journeys: ${map.journeys.length}`);
  lines.push(`Failed checks: ${summary.failed}`);
  lines.push('');
  lines.push('| Journey | Viewport | Result | Notes |');
  lines.push('| --- | --- | --- | --- |');
  for (const item of summary.results) {
    const notes = item.issues.length ? item.issues.join('; ').replace(/\|/g, '/') : 'clean';
    lines.push(`| ${item.id} | ${item.viewport} | ${item.issues.length ? 'fail' : 'pass'} | ${notes} |`);
  }
  lines.push('');
  lines.push('## Evidence');
  lines.push('');
  for (const item of summary.results) {
    if (item.video) lines.push(`- ${item.id} ${item.viewport}: \`${rel(runDir, item.video)}\``);
    else if (item.screenshot) lines.push(`- ${item.id} ${item.viewport}: \`${rel(runDir, item.screenshot)}\``);
  }
  lines.push('');
  const file = path.join(runDir, 'report.md');
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  return file;
}

export function writeProveReport(outDir, payload) {
  const rows = payload.rows || [];
  const regressions = rows.filter((row) => row.status === 'regression');
  const fixedRows = rows.filter((row) => row.status === 'fixed');
  const lines = [];

  lines.push('## proofreel');
  lines.push('');
  lines.push(`**${verdictLine(payload, regressions, fixedRows)}**`);
  lines.push('');
  lines.push(`- Before: ${payload.beforeFailed} failing viewport checks`);
  lines.push(`- After: ${payload.afterFailed} failing viewport checks`);
  lines.push(`- Fixed: ${fixedRows.length} journey check(s)`);
  lines.push(`- New failures: ${regressions.length}`);
  lines.push('');

  if (regressions.length) {
    lines.push('### New failures in this change');
    lines.push('');
    for (const row of regressions) {
      for (const issue of (row.afterIssues || [])) lines.push(`- \`${row.id}\` ${issue}`);
    }
    lines.push('');
  }

  if (fixedRows.length) {
    lines.push('### Fixed');
    lines.push('');
    for (const row of fixedRows) lines.push(`- \`${row.id}\` was: ${(row.beforeIssues || []).join('; ')}`);
    lines.push('');
  }

  lines.push('| Journey | Before | After | Status |');
  lines.push('| --- | --- | --- | --- |');
  for (const row of rows) {
    const label = STATUS_LABEL[row.status] || row.status;
    lines.push(`| ${row.id} | ${String(row.before).replace(/\|/g, '/')} | ${String(row.after).replace(/\|/g, '/')} | ${label} |`);
  }
  lines.push('');

  if (payload.sideBySide && payload.sideBySide.length) {
    lines.push('### Side by side');
    lines.push('');
    for (const file of payload.sideBySide) {
      lines.push(`- \`${path.relative(outDir, file).replace(/\\/g, '/')}\``);
    }
    lines.push('');
  }
  if (payload.gif) {
    lines.push(`Demo GIF: \`${path.relative(outDir, payload.gif).replace(/\\/g, '/')}\``);
    lines.push('');
  }

  const meta = payload.meta;
  if (meta) {
    const bits = [];
    if (meta.commit) bits.push(`commit \`${meta.commit}\`${meta.dirty ? ' (dirty tree)' : ''}`);
    if (meta.base) bits.push(`base \`${meta.base}\``);
    if (meta.durationMs) bits.push(`${(meta.durationMs / 1000).toFixed(1)}s`);
    if (meta.proofreel) bits.push(`proofreel ${meta.proofreel}`);
    if (meta.node) bits.push(`node ${meta.node}`);
    if (meta.generatedAt) bits.push(meta.generatedAt);
    if (bits.length) {
      lines.push(`Recorded with ${bits.join(', ')}.`);
      lines.push('');
    }
  }

  lines.push('Open `report.md` next to the videos before you merge.');
  lines.push('');
  const file = path.join(outDir, 'report.md');
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  return file;
}
