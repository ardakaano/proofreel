import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { verdictLine, writeProveReport } from '../skill/proofreel/scripts/report.mjs';

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'proofreel-report-'));
}

function payload(rows, extra = {}) {
  const regressions = rows.filter((row) => row.status === 'regression').length;
  const fixed = rows.filter((row) => row.status === 'fixed').length;
  return {
    beforeFailed: rows.filter((row) => row.beforeIssues.length).length,
    afterFailed: rows.filter((row) => row.afterIssues.length).length,
    regressions,
    fixed,
    rows,
    sideBySide: [],
    gif: null,
    meta: { commit: 'abc1234', base: 'main', durationMs: 42000, proofreel: '0.2.0', node: 'v22.0.0', dirty: false },
    ...extra,
  };
}

test('a regression is called out and blocks the merge', () => {
  const dir = tmp();
  const file = writeProveReport(
    dir,
    payload([
      {
        id: 'about',
        status: 'regression',
        before: 'pass',
        after: '1 issues, first: mobile: console errors: boom',
        beforeIssues: [],
        afterIssues: ['mobile: console errors: boom'],
      },
    ]),
  );
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /New failures: 1 journey check\(s\) broke in this change/);
  assert.match(text, /### New failures in this change/);
  assert.match(text, /- `about` mobile: console errors: boom/);
  assert.match(text, /\| about \| pass \| .* \| REGRESSION \|/);
});

test('a fixed journey reads as a good change and lists what was fixed', () => {
  const dir = tmp();
  const file = writeProveReport(
    dir,
    payload([
      {
        id: 'pricing',
        status: 'fixed',
        before: '2 issues, first: desktop: broken images: /missing-shot.svg',
        after: 'pass',
        beforeIssues: ['desktop: broken images: /missing-shot.svg', 'mobile: broken images: /missing-shot.svg'],
        afterIssues: [],
      },
    ]),
  );
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /The change looks good: 1 check\(s\) fixed and nothing new broke/);
  assert.match(text, /### Fixed/);
  assert.match(text, /\| pricing \| .* \| pass \| FIXED \|/);
  assert.match(text, /Recorded with commit `abc1234`/);
});

test('pre-existing failures do not masquerade as a regression', () => {
  const dir = tmp();
  const file = writeProveReport(
    dir,
    payload([
      {
        id: 'pricing',
        status: 'unchanged',
        before: '1 issues, first: mobile: overflow',
        after: '1 issues, first: mobile: overflow',
        beforeIssues: ['mobile: overflow'],
        afterIssues: ['mobile: overflow'],
      },
    ]),
  );
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /No new failures\. 1 pre-existing failing check\(s\) remain/);
  assert.match(text, /\| pricing \| .* \| .* \| unchanged \|/);
  assert.equal(/broke in this change/.test(text), false);
  assert.equal(/pre-existing failing check/.test(text), true);
});

test('verdictLine picks a single clear sentence per case', () => {
  const clean = { afterFailed: 0 };
  assert.match(verdictLine({ afterFailed: 1 }, [{ id: 'x' }], []), /^New failures: 1/);
  assert.match(verdictLine({ afterFailed: 0 }, [], [{ id: 'y' }]), /looks good/);
  assert.match(verdictLine(clean, [], []), /Both sides pass/);
  assert.match(verdictLine({ afterFailed: 2 }, [], [{ id: 'y' }]), /No new failures\. 2 pre-existing/);
});
