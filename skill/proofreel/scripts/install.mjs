import fs from 'node:fs';
import path from 'node:path';
import { SKILL_ROOT, exists } from './util.mjs';

// `.agents/skills` is the vendor-neutral default. The other layouts still work,
// but only when the target repo already uses them or the user asks for one.
export const AGENT_DIRS = [
  { flag: 'agents', dir: path.join('.agents', 'skills') },
  { flag: 'claude', dir: path.join('.claude', 'skills') },
  { flag: 'cursor', dir: path.join('.cursor', 'skills') },
  { flag: 'opencode', dir: path.join('.opencode', 'skills') },
];

export const CANONICAL = AGENT_DIRS[0];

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

export function targetDirs(cwd, flags = {}) {
  if (flags.all) return AGENT_DIRS;
  const wanted = AGENT_DIRS.filter((item) => flags[item.flag]);
  if (wanted.length) return wanted;
  const existing = AGENT_DIRS.filter((item) => exists(path.join(cwd, item.dir)));
  if (existing.length) return existing;
  return [CANONICAL];
}

export function installSkill(cwd, flags = {}) {
  const copied = [];
  for (const item of targetDirs(cwd, flags)) {
    const dest = path.join(cwd, item.dir, 'proofreel');
    fs.rmSync(dest, { recursive: true, force: true });
    copyDir(SKILL_ROOT, dest);
    copied.push(dest);
  }
  return copied;
}
