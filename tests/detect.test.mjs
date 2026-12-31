import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { detectSite } from '../skill/proofreel/scripts/detect.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STATIC = path.join(ROOT, 'examples', 'static');
const NEXT = path.join(ROOT, 'examples', 'next-static');

test('a plain folder of html is detected as a static folder', () => {
  const plan = detectSite(STATIC, {});
  assert.equal(plan.kind, 'static-folder');
  assert.equal(plan.mode, 'serve');
  assert.equal(plan.dir, STATIC);
});

test('a next export is detected with its out/ folder and trailing slash', () => {
  const plan = detectSite(NEXT, {});
  assert.equal(plan.kind, 'next-export');
  assert.equal(plan.trailingSlash, true);
  assert.match(plan.dir, /out$/);
});

test('overrides win over detection', () => {
  const url = detectSite(STATIC, { url: 'http://127.0.0.1:3000' });
  assert.equal(url.kind, 'url');
  assert.equal(url.mode, 'url');

  const cmd = detectSite(STATIC, { cmd: 'npm run dev' });
  assert.equal(cmd.mode, 'command');
  assert.equal(cmd.cmd, 'npm run dev');
});

test('an empty folder is unknown, so doctor can fail loudly', () => {
  const plan = detectSite(path.join(ROOT, 'tests'), {});
  assert.equal(plan.kind, 'unknown');
});
