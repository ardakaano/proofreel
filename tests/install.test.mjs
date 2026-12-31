import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { CANONICAL, installSkill, targetDirs } from '../skill/proofreel/scripts/install.mjs';

function tmpRepo() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'proofreel-install-'));
}

test('a fresh repo gets the vendor-neutral layout only', () => {
  const cwd = tmpRepo();
  const copied = installSkill(cwd, {});
  assert.equal(copied.length, 1);
  assert.equal(copied[0], path.join(cwd, CANONICAL.dir, 'proofreel'));
  assert.ok(fs.existsSync(path.join(copied[0], 'scripts', 'main.mjs')));
  assert.ok(fs.existsSync(path.join(copied[0], 'SKILL.md')));
  for (const other of ['.cursor', '.claude', '.opencode']) {
    assert.equal(fs.existsSync(path.join(cwd, other)), false, `${other} should not be created`);
  }
});

test('an existing vendor skill folder is respected', () => {
  const cwd = tmpRepo();
  fs.mkdirSync(path.join(cwd, '.claude', 'skills'), { recursive: true });
  const targets = targetDirs(cwd, {});
  assert.deepEqual(targets.map((item) => item.flag), ['claude']);

  const copied = installSkill(cwd, {});
  assert.equal(copied.length, 1);
  assert.match(copied[0], /\.claude[\\/]skills[\\/]proofreel$/);
  assert.equal(fs.existsSync(path.join(cwd, '.agents')), false);
});

test('--all installs every supported layout', () => {
  const cwd = tmpRepo();
  const copied = installSkill(cwd, { all: true });
  assert.equal(copied.length, 4);
  for (const dir of ['.agents', '.claude', '.cursor', '.opencode']) {
    assert.ok(fs.existsSync(path.join(cwd, dir, 'skills', 'proofreel', 'SKILL.md')), dir);
  }
});

test('an explicit flag wins over detection', () => {
  const cwd = tmpRepo();
  fs.mkdirSync(path.join(cwd, '.cursor', 'skills'), { recursive: true });
  const copied = installSkill(cwd, { claude: true });
  assert.equal(copied.length, 1);
  assert.match(copied[0], /\.claude[\\/]skills[\\/]proofreel$/);
});

test('re-installing replaces the old skill folder', () => {
  const cwd = tmpRepo();
  const [dest] = installSkill(cwd, {});
  fs.writeFileSync(path.join(dest, 'stale.txt'), 'old');
  installSkill(cwd, {});
  assert.equal(fs.existsSync(path.join(dest, 'stale.txt')), false);
});
