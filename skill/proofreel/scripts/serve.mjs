#!/usr/bin/env node
// Tiny static server for a folder of HTML. Unknown paths can return 404.html.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

function safeJoin(root, rel) {
  const resolved = path.resolve(root, rel);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return null;
  return resolved;
}

function candidates(root, pathname) {
  const clean = decodeURIComponent(pathname.split('?')[0] || '/');
  const rel = clean.replace(/^\/+/, '');
  const list = [];
  if (!rel || clean.endsWith('/')) {
    list.push(path.join(root, rel, 'index.html'));
  } else {
    list.push(path.join(root, rel));
    list.push(path.join(root, `${rel}.html`));
    list.push(path.join(root, rel, 'index.html'));
  }
  return list.map((file) => safeJoin(root, path.relative(root, file))).filter(Boolean);
}

export function startStaticServer({ root, port, host = '127.0.0.1' }) {
  const abs = path.resolve(root);
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', `http://${host}`);
    for (const file of candidates(abs, url.pathname)) {
      if (fs.existsSync(file) && fs.statSync(file).isFile()) {
        const ext = path.extname(file).toLowerCase();
        res.writeHead(200, { 'content-type': TYPES[ext] || 'application/octet-stream' });
        fs.createReadStream(file).pipe(res);
        return;
      }
    }
    const missing = path.join(abs, '404.html');
    if (fs.existsSync(missing)) {
      res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
      fs.createReadStream(missing).pipe(res);
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  });

  return new Promise((resolve, reject) => {
    const tryListen = (candidate, attemptsLeft) => {
      const onError = (err) => {
        server.off('error', onError);
        if (err && err.code === 'EADDRINUSE' && attemptsLeft > 0) {
          tryListen(0, attemptsLeft - 1);
          return;
        }
        reject(err);
      };
      server.on('error', onError);
      server.listen(candidate, host, () => {
        server.off('error', onError);
        const chosen = server.address().port;
        resolve({
          server,
          url: `http://${host}:${chosen}`,
          close: () =>
            new Promise((done) => {
              server.close(() => done());
            }),
        });
      });
    };
    tryListen(port, 5);
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = process.argv[2] || '.';
  const port = Number(process.argv[3] || 4173);
  startStaticServer({ root, port }).then((started) => {
    console.log(`serving ${path.resolve(root)} on ${started.url}`);
  });
}
