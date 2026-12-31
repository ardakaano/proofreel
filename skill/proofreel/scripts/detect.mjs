import fs from 'node:fs';
import path from 'node:path';
import { exists, readJson } from './util.mjs';

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function findNextConfig(cwd) {
  for (const name of ['next.config.js', 'next.config.mjs', 'next.config.ts', 'next.config.cjs']) {
    const file = path.join(cwd, name);
    if (exists(file)) return file;
  }
  return null;
}

function nextExport(cwd) {
  const file = findNextConfig(cwd);
  if (!file) return false;
  const text = readText(file);
  return /output\s*:\s*['"]export['"]/.test(text);
}

function trailingSlash(cwd) {
  const file = findNextConfig(cwd);
  if (!file) return false;
  return /trailingSlash\s*:\s*true/.test(readText(file));
}

function hasIndex(dir) {
  return exists(path.join(dir, 'index.html'));
}

function packageInfo(cwd) {
  const file = path.join(cwd, 'package.json');
  if (!exists(file)) return null;
  try {
    return readJson(file);
  } catch {
    return null;
  }
}

function scriptCommand(pkg, name) {
  if (!pkg || !pkg.scripts || !pkg.scripts[name]) return null;
  return `npm run ${name}`;
}

function withPort(command, port, kind) {
  if (!command) return command;
  if (kind === 'next-dev') {
    if (/\bnext\s+dev\b/.test(command) || command === 'npm run dev') {
      return `${command} -- --port ${port} --hostname 127.0.0.1`;
    }
  }
  if (kind === 'next-start') {
    return `${command} -- --port ${port} --hostname 127.0.0.1`;
  }
  return command;
}

export function loadConfig(cwd) {
  for (const name of ['proofreel.config.json', '.proofreel/config.json']) {
    const file = path.join(cwd, name);
    if (exists(file)) return { file, ...readJson(file) };
  }
  return {};
}

export function detectSite(cwd, overrides = {}) {
  const config = loadConfig(cwd);
  const merged = { ...config, ...overrides };
  const pkg = packageInfo(cwd);
  const deps = { ...(pkg && pkg.dependencies), ...(pkg && pkg.devDependencies) };
  const isNext = Boolean(deps.next) || Boolean(findNextConfig(cwd));
  const exported = isNext && nextExport(cwd);

  const result = {
    cwd,
    kind: 'unknown',
    mode: merged.mode || 'auto',
    url: merged.url || null,
    cmd: merged.cmd || null,
    dir: merged.dir || null,
    port: merged.port ? Number(merged.port) : null,
    build: merged.build || null,
    trailingSlash: trailingSlash(cwd),
    notes: [],
  };

  if (result.url) {
    result.kind = 'url';
    result.mode = 'url';
    result.notes.push('using the URL you passed; proofreel will not start a server');
    return result;
  }

  if (result.cmd) {
    result.kind = isNext ? 'next' : 'command';
    result.mode = 'command';
    result.notes.push('using the start command you passed');
    return result;
  }

  if (result.dir) {
    result.kind = 'static-folder';
    result.mode = 'serve';
    result.dir = path.resolve(cwd, result.dir);
    result.notes.push(`serving folder ${result.dir}`);
    return result;
  }

  if (merged.mode === 'dev' && isNext) {
    result.kind = 'next';
    result.mode = 'command';
    result.cmd = scriptCommand(pkg, 'dev') || 'npx next dev';
    result.notes.push('forced Next.js dev server');
    return result;
  }

  if ((merged.mode === 'static' || exported) && isNext) {
    result.kind = 'next-export';
    result.mode = 'serve';
    result.dir = path.resolve(cwd, merged.outDir || 'out');
    result.build = merged.build || scriptCommand(pkg, 'build') || 'npx next build';
    result.notes.push('Next.js static export: build, then serve out/');
    return result;
  }

  if (isNext) {
    result.kind = 'next';
    result.mode = 'command';
    result.cmd = scriptCommand(pkg, 'dev') || scriptCommand(pkg, 'start') || 'npx next dev';
    result.notes.push('Next.js app: starting the dev server');
    return result;
  }

  const preferredScripts = ['dev', 'start', 'preview', 'serve'];
  for (const name of preferredScripts) {
    const cmd = scriptCommand(pkg, name);
    if (cmd) {
      result.kind = 'command';
      result.mode = 'command';
      result.cmd = cmd;
      result.notes.push(`using package.json script "${name}"`);
      return result;
    }
  }

  if (hasIndex(cwd)) {
    result.kind = 'static-folder';
    result.mode = 'serve';
    result.dir = cwd;
    result.notes.push('plain folder with index.html');
    return result;
  }

  for (const folder of ['out', 'dist', 'build', 'public', '_site']) {
    const dir = path.join(cwd, folder);
    if (hasIndex(dir)) {
      result.kind = 'static-folder';
      result.mode = 'serve';
      result.dir = dir;
      result.notes.push(`found ${folder}/index.html`);
      return result;
    }
  }

  result.notes.push('could not detect how to start this site; pass --url, --cmd, or --dir');
  return result;
}

export function commandFor(plan, port) {
  if (plan.mode !== 'command' || !plan.cmd) return plan.cmd;
  if (plan.kind === 'next' || /\bnext\b/.test(plan.cmd)) {
    if (/\bstart\b/.test(plan.cmd)) return withPort(plan.cmd, port, 'next-start');
    return withPort(plan.cmd, port, 'next-dev');
  }
  return plan.cmd;
}
