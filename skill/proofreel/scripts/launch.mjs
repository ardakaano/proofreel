import { spawn } from 'node:child_process';
import path from 'node:path';
import { commandFor, detectSite } from './detect.mjs';
import { startStaticServer } from './serve.mjs';
import { exists, freePort, killTree, run, sleep, waitForUrl } from './util.mjs';

function extractUrl(text) {
  const match = text.match(/https?:\/\/(?:127\.0\.0\.1|localhost|0\.0\.0\.0):\d+/);
  return match ? match[0].replace('0.0.0.0', '127.0.0.1').replace('localhost', '127.0.0.1') : null;
}

export async function startSite(cwd, overrides = {}) {
  const plan = detectSite(cwd, overrides);
  if (plan.kind === 'unknown') {
    throw new Error(plan.notes.join('; '));
  }

  if (plan.mode === 'url') {
    await waitForUrl(plan.url, 15000);
    return { plan, url: plan.url.replace(/\/$/, ''), stop: async () => {} };
  }

  const port = plan.port || (await freePort(overrides.port ? Number(overrides.port) : 4173));

  if (plan.mode === 'serve') {
    if (plan.build && (overrides.rebuild || !exists(path.join(plan.dir, 'index.html')))) {
      await run(plan.build, [], { cwd, shell: true, env: process.env });
    }
    if (!exists(path.join(plan.dir, 'index.html'))) {
      throw new Error(`static folder is missing index.html: ${plan.dir}`);
    }
    const started = await startStaticServer({ root: plan.dir, port });
    await waitForUrl(started.url, 10000);
    return {
      plan,
      url: started.url,
      stop: started.close,
    };
  }

  const cmd = commandFor(plan, port);
  const child = spawn(cmd, {
    cwd,
    shell: true,
    detached: process.platform !== 'win32',
    env: { ...process.env, PORT: String(port), HOSTNAME: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let log = '';
  const onData = (chunk) => {
    log += chunk.toString();
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);

  const expected = `http://127.0.0.1:${port}`;
  const startedAt = Date.now();
  let url = expected;
  while (Date.now() - startedAt < 90000) {
    const found = extractUrl(log);
    if (found) url = found.replace(/\/$/, '');
    try {
      await waitForUrl(url, 800);
      return {
        plan,
        url,
        stop: async () => {
          killTree(child);
          await sleep(200);
        },
      };
    } catch {
      if (child.exitCode !== null) {
        throw new Error(`start command exited early: ${cmd}\n${log}`);
      }
    }
  }
  killTree(child);
  throw new Error(`start command did not become ready: ${cmd}\n${log}`);
}
