import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { PACKAGE_ROOT, SKILL_ROOT, exists, findChrome, run } from './util.mjs';

function tryResolve(root) {
  const pkg = path.join(root, 'package.json');
  if (!exists(pkg) && !exists(path.join(root, 'node_modules', 'playwright'))) return null;
  try {
    const req = createRequire(exists(pkg) ? pkg : path.join(root, 'node_modules', 'playwright', 'package.json'));
    return req.resolve('playwright');
  } catch {
    return null;
  }
}

export async function loadPlaywright(projectRoot) {
  const cache = path.join(os.homedir(), '.cache', 'proofreel', 'runtime');
  const roots = [
    projectRoot,
    path.join(projectRoot, '.proofreel', 'runtime'),
    SKILL_ROOT,
    PACKAGE_ROOT,
    cache,
  ];

  for (const root of roots) {
    const resolved = tryResolve(root);
    if (resolved) {
      const mod = await import(pathToFileURL(resolved).href);
      return mod.chromium ? mod : mod.default;
    }
  }

  fs.mkdirSync(cache, { recursive: true });
  const pkgFile = path.join(cache, 'package.json');
  if (!exists(pkgFile)) {
    fs.writeFileSync(pkgFile, `${JSON.stringify({ name: 'proofreel-runtime', private: true }, null, 2)}\n`);
  }
  console.error('proofreel: installing playwright into ~/.cache/proofreel/runtime');
  await run('npm', ['install', 'playwright@1.66.1'], { cwd: cache });
  const resolved = tryResolve(cache);
  if (!resolved) throw new Error('playwright install finished but the package could not be resolved');
  const mod = await import(pathToFileURL(resolved).href);
  return mod.chromium ? mod : mod.default;
}

export async function ensureBrowser(playwright) {
  const chrome = findChrome();
  try {
    const browser = await playwright.chromium.launch({
      headless: true,
      executablePath: chrome || undefined,
      args: ['--no-sandbox'],
    });
    await browser.close();
    return chrome;
  } catch (err) {
    if (chrome) throw err;
  }
  console.error('proofreel: installing Chromium for Playwright');
  await run('npx', ['--yes', 'playwright', 'install', 'chromium']);
  return null;
}
