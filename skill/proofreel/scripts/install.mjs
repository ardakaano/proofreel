import fs from 'node:fs';
import path from 'node:path';
import { SKILL_ROOT, exists } from './util.mjs';

export const AGENT_DIRS = [
  { flag: 'cursor', dir: path.join('.cursor', 'skills') },
  { flag: 'claude', dir: path.join('.claude', 'skills') },
  { flag: 'opencode', dir: path.join('.opencode', 'skills') },
  { flag: 'agents', dir: path.join('.agents', 'skills') },
];

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

export function installSkill(cwd, flags = {}) {
  const wanted = AGENT_DIRS.filter((item) => flags[item.flag]);
  let targets = [];
  if (flags.all) targets = AGENT_DIRS;
  else if (wanted.length) targets = wanted;
  else {
    targets = AGENT_DIRS.filter((item) => exists(path.join(cwd, item.dir)));
    if (!targets.length) targets = AGENT_DIRS;
  }

  const copied = [];
  for (const item of targets) {
    const dest = path.join(cwd, item.dir, 'proofreel');
    fs.rmSync(dest, { recursive: true, force: true });
    copyDir(SKILL_ROOT, dest);
    copied.push(dest);
  }
  return copied;
}
