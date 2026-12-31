import test from 'node:test';
import assert from 'node:assert/strict';

import { countRows, rowStatus, rowsFor, stripOrigin, viewFor } from '../skill/proofreel/scripts/prove.mjs';

function summary(url, results) {
  return {
    url,
    failed: results.filter((item) => item.issues.length).length,
    results,
  };
}

const ORIGIN = 'http://127.0.0.1:4173';

test('stripOrigin removes the local server origin from issue text', () => {
  assert.equal(
    stripOrigin('broken images: http://127.0.0.1:4173/missing-shot.svg', ORIGIN),
    'broken images: /missing-shot.svg',
  );
  assert.equal(stripOrigin('no url here', null), 'no url here');
});

test('rowStatus tells regressions apart from everything else', () => {
  const clean = { count: 0, issues: [] };
  const one = { count: 1, issues: ['mobile: broken images: /a.svg'] };
  const two = { count: 1, issues: ['mobile: broken images: /b.svg'] };

  assert.equal(rowStatus(clean, clean), 'pass');
  assert.equal(rowStatus(one, clean), 'fixed');
  assert.equal(rowStatus(clean, one), 'regression');
  assert.equal(rowStatus(one, one), 'unchanged');
  assert.equal(rowStatus(one, two), 'still-failing');
});

test('viewFor counts every issue but keeps the table cell short', () => {
  const view = viewFor(
    summary(ORIGIN, [
      { id: 'pricing', viewport: 'desktop', issues: ['broken images: http://127.0.0.1:4173/missing-shot.svg'] },
      { id: 'pricing', viewport: 'mobile', issues: ['broken images: http://127.0.0.1:4173/missing-shot.svg'] },
    ]),
    'pricing',
    ORIGIN,
  );
  assert.equal(view.count, 2);
  assert.deepEqual(view.issues, [
    'desktop: broken images: /missing-shot.svg',
    'mobile: broken images: /missing-shot.svg',
  ]);
  assert.match(view.text, /^2 issues, first: desktop: broken images: \/missing-shot\.svg$/);
  assert.ok(view.text.length < 200);
});

test('rowsFor marks a fixed journey and a regressed journey', () => {
  const before = summary(ORIGIN, [
    { id: 'pricing', viewport: 'mobile', issues: ['broken images: http://127.0.0.1:4173/x.svg'] },
    { id: 'about', viewport: 'mobile', issues: [] },
  ]);
  const after = summary(ORIGIN, [
    { id: 'pricing', viewport: 'mobile', issues: [] },
    { id: 'about', viewport: 'mobile', issues: ['console errors: boom'] },
  ]);
  const rows = rowsFor(before, after, ORIGIN);
  assert.deepEqual(rows.map((row) => [row.id, row.status]), [['pricing', 'fixed'], ['about', 'regression']]);

  const counts = countRows(rows);
  assert.equal(counts.fixed, 1);
  assert.equal(counts.regressions, 1);
  assert.equal(counts.failing, 1);
  assert.equal(counts.regressionRows[0].id, 'about');
});

test('a failed-after run with no clean before is not counted as a regression', () => {
  const before = summary(ORIGIN, [{ id: 'pricing', viewport: 'mobile', issues: ['overflow'] }]);
  const after = summary(ORIGIN, [{ id: 'pricing', viewport: 'mobile', issues: ['overflow'] }]);
  const counts = countRows(rowsFor(before, after, ORIGIN));
  assert.equal(counts.regressions, 0);
  assert.equal(counts.fixed, 0);
  assert.equal(counts.failing, 1);
});
