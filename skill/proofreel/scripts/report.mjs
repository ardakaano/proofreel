import fs from 'node:fs';
import path from 'node:path';

function rel(runDir, file) {
  if (!file) return '';
  return path.relative(runDir, file).replace(/\\/g, '/');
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
  const lines = [];
  lines.push('## proofreel');
  lines.push('');
  lines.push(payload.afterFailed ? 'After the change, proofreel still found problems.' : 'The change looks good on the recorded journeys.');
  lines.push('');
  lines.push(`- Before: ${payload.beforeFailed} failing viewport checks`);
  lines.push(`- After: ${payload.afterFailed} failing viewport checks`);
  lines.push('');
  lines.push('| Journey | Before | After |');
  lines.push('| --- | --- | --- |');
  for (const row of payload.rows) {
    lines.push(`| ${row.id} | ${row.before} | ${row.after} |`);
  }
  lines.push('');
  if (payload.sideBySide.length) {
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
  lines.push('Open `report.md` next to the videos before you merge.');
  lines.push('');
  const file = path.join(outDir, 'report.md');
  fs.writeFileSync(file, `${lines.join('\n')}\n`);
  return file;
}
