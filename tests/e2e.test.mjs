import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { hasFfmpeg } from '../skill/proofreel/scripts/media.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BIN = path.join(ROOT, 'bin', 'proofreel.mjs');

function prove(beforeDir, afterDir) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'proofreel-e2e-'));
  const run = spawnSync(
    process.execPath,
    [BIN, 'prove', '--cwd', 'examples', '--before-dir', beforeDir, '--after-dir', afterDir, '--map', 'demo-map.yaml', '--out', out],
    { cwd: ROOT, encoding: 'utf8', timeout: 600000 },
  );
  const reportFile = path.join(out, 'report.md');
  const report = fs.existsSync(reportFile) ? fs.readFileSync(reportFile, 'utf8') : '';
  const proofFile = path.join(out, 'proof.json');
  const proof = fs.existsSync(proofFile) ? JSON.parse(fs.readFileSync(proofFile, 'utf8')) : null;
  return { ...run, out, report, proof };
}

test('the bundled demo proves a fix and exits 0', { timeout: 900000 }, () => {
  const run = prove('static-bug', 'static');
  assert.equal(run.status, 0, `stderr: ${run.stderr}\nstdout: ${run.stdout}`);
  assert.match(run.report, /The change looks good/);
  assert.match(run.report, /New failures: 0/);
  assert.match(run.report, /\| pricing \| .* \| pass \| FIXED \|/);
  assert.ok(fs.existsSync(path.join(run.out, 'after', 'report.md')), 'after report written');
  if (hasFfmpeg()) {
    assert.ok(fs.existsSync(path.join(run.out, 'side-by-side', 'pricing-mobile.mp4')), 'side-by-side mp4 written');
  } else {
    assert.ok(fs.existsSync(path.join(run.out, 'after', 'screenshots')), 'screenshots kept without ffmpeg');
  }
  assert.ok(run.proof, 'proof.json written');
  assert.equal(run.proof.regressions, 0);
  assert.equal(run.proof.fixed, 1);
  assert.ok(run.proof.meta.durationMs > 0);
});

test('reversing the demo fixture is reported as a regression and exits 2', { timeout: 900000 }, () => {
  const run = prove('static', 'static-bug');
  assert.equal(run.status, 2, `expected exit 2, got ${run.status}\nstderr: ${run.stderr}`);
  assert.match(run.report, /New failures: 1 journey check\(s\) broke in this change/);
  assert.match(run.report, /### New failures in this change/);
  assert.match(run.report, /\| pricing \| pass \| .* \| REGRESSION \|/);
  assert.equal(run.proof.regressions, 1);
  assert.equal(run.proof.fixed, 0);
});
