import fs from 'node:fs';
import path from 'node:path';
import { startSite } from './launch.mjs';
import { dumpYaml, parseYaml } from './yaml.mjs';
import { exists, slug } from './util.mjs';

const PAGE_EXT = new Set(['.html', '.htm']);
const SKIP_DIR = new Set(['node_modules', '.git', '.next', '.proofreel', 'dist', 'out']);

function walk(dir, acc = []) {
  if (!exists(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.well-known') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIR.has(entry.name)) continue;
      walk(full, acc);
    } else acc.push(full);
  }
  return acc;
}

function addPath(set, value, trailingSlash) {
  if (!value) return;
  let next = value.trim();
  if (!next.startsWith('/')) next = `/${next}`;
  next = next.split('#')[0].split('?')[0];
  if (!next) return;
  if (next !== '/' && next.endsWith('/')) next = next.slice(0, -1);
  if (next === '/404' || next === '/404.html') return;
  set.add(next || '/');
}

function fromSitemapXml(xml, trailingSlash, set) {
  const matches = xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi);
  for (const match of matches) {
    try {
      const url = new URL(match[1].trim(), 'http://127.0.0.1');
      addPath(set, url.pathname, trailingSlash);
    } catch {
      addPath(set, match[1].trim(), trailingSlash);
    }
  }
}

function nextRoutes(cwd, trailingSlash, set) {
  const roots = [
    path.join(cwd, 'app'),
    path.join(cwd, 'src', 'app'),
    path.join(cwd, 'pages'),
    path.join(cwd, 'src', 'pages'),
  ];
  for (const root of roots) {
    for (const file of walk(root)) {
      const base = path.basename(file);
      const rel = path.relative(root, file).replace(/\\/g, '/');
      if (root.endsWith(`${path.sep}app`) || root.endsWith('/app')) {
        if (!/^page\.(js|jsx|ts|tsx|mdx)$/.test(base)) continue;
        let route = '/' + path.dirname(rel).replace(/\\/g, '/');
        if (route === '/.') route = '/';
        route = route
          .split('/')
          .filter((part) => part && !(part.startsWith('(') && part.endsWith(')')))
          .join('/');
        route = route ? `/${route}` : '/';
        if (route.includes('[')) continue;
        addPath(set, route, trailingSlash);
      } else {
        if (!/\.(js|jsx|ts|tsx|mdx)$/.test(base)) continue;
        if (base.startsWith('_') || rel.startsWith('api/')) continue;
        let route = '/' + rel.replace(/\.(js|jsx|ts|tsx|mdx)$/, '');
        route = route.replace(/\/index$/, '') || '/';
        if (route.includes('[')) continue;
        addPath(set, route, trailingSlash);
      }
    }
  }
}

function staticHtmlRoutes(cwd, trailingSlash, set) {
  const roots = [cwd, path.join(cwd, 'out'), path.join(cwd, 'dist'), path.join(cwd, 'public')];
  for (const root of roots) {
    if (!exists(root)) continue;
    for (const file of walk(root)) {
      if (!PAGE_EXT.has(path.extname(file).toLowerCase())) continue;
      let rel = path.relative(root, file).replace(/\\/g, '/');
      if (rel === '404.html' || rel === '404/index.html') continue;
      if (rel.endsWith('/index.html')) rel = rel.slice(0, -'index.html'.length);
      else if (rel === 'index.html') rel = '';
      else rel = rel.replace(/\.html?$/, '');
      addPath(set, `/${rel}`, trailingSlash || rel.endsWith('/'));
    }
  }
}

function localSitemaps(cwd) {
  return [
    path.join(cwd, 'sitemap.xml'),
    path.join(cwd, 'public', 'sitemap.xml'),
    path.join(cwd, 'out', 'sitemap.xml'),
    path.join(cwd, 'dist', 'sitemap.xml'),
  ].filter(exists);
}

async function fetchText(url) {
  const res = await fetch(url, { redirect: 'follow' });
  const text = await res.text();
  return { status: res.status, text, url: res.url };
}

function extractTitle(html) {
  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const clean = (value) => value.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  return {
    title: title ? clean(title[1]) : '',
    heading: h1 ? clean(h1[1]) : '',
  };
}

function extractLinks(html, baseUrl) {
  const hrefs = [];
  const matches = html.matchAll(/href\s*=\s*["']([^"']+)["']/gi);
  for (const match of matches) {
    try {
      const url = new URL(match[1], baseUrl);
      if (url.origin !== new URL(baseUrl).origin) continue;
      if (url.pathname.startsWith('/_next/')) continue;
      if (path.extname(url.pathname) && !PAGE_EXT.has(path.extname(url.pathname))) continue;
      hrefs.push(url.pathname);
    } catch {
      // ignore bad href
    }
  }
  return hrefs;
}

function pageId(route) {
  if (route === '/') return 'home';
  return slug(route);
}

function journeyFor(route, meta) {
  const checks = [{ status: route.includes('missing') ? 404 : 200 }];
  if (meta.heading) checks.push({ heading: meta.heading });
  else if (meta.title) checks.push({ title: meta.title });
  checks.push({ noBrokenImages: true });
  checks.push({ noMobileOverflow: true });
  return {
    id: pageId(route),
    path: route,
    title: meta.heading || meta.title || route,
    reach: [`Open ${route}`],
    steps: [{ goto: route }],
    checks,
  };
}

export function defaultMapPath(cwd) {
  const yaml = path.join(cwd, '.proofreel', 'feature-map.yaml');
  const json = path.join(cwd, '.proofreel', 'feature-map.json');
  if (exists(yaml)) return yaml;
  if (exists(json)) return json;
  return yaml;
}

export function readFeatureMap(file) {
  const text = fs.readFileSync(file, 'utf8');
  if (file.endsWith('.json')) return JSON.parse(text);
  return parseYaml(text);
}

export async function generateMap(cwd, overrides = {}) {
  const started = overrides.url
    ? { url: overrides.url.replace(/\/$/, ''), stop: async () => {}, plan: { trailingSlash: false } }
    : await startSite(cwd, overrides);
  const trailing = Boolean(started.plan && started.plan.trailingSlash);
  const routes = new Set();
  addPath(routes, '/', trailing);

  for (const file of localSitemaps(cwd)) {
    fromSitemapXml(fs.readFileSync(file, 'utf8'), trailing, routes);
  }
  try {
    const live = await fetchText(`${started.url}/sitemap.xml`);
    if (live.status === 200 && live.text.includes('<loc>')) fromSitemapXml(live.text, trailing, routes);
  } catch {
    // sitemap is optional
  }

  nextRoutes(cwd, trailing, routes);
  staticHtmlRoutes(cwd, trailing, routes);

  const queue = ['/'];
  const seen = new Set();
  while (queue.length && seen.size < 40) {
    const route = queue.shift();
    if (seen.has(route)) continue;
    seen.add(route);
    try {
      const page = await fetchText(started.url + route);
      if (page.status >= 400) continue;
      for (const href of extractLinks(page.text, started.url + route)) {
        addPath(routes, href, trailing);
        if (!seen.has(href) && queue.length < 40) queue.push(href);
      }
    } catch {
      // keep going
    }
  }

  if (exists(path.join(cwd, '404.html')) || exists(path.join(cwd, 'out', '404.html'))) {
    addPath(routes, trailing ? '/proofreel-missing-page/' : '/proofreel-missing-page', trailing);
  }

  const journeys = [];
  for (const route of [...routes].sort((a, b) => a.localeCompare(b))) {
    let meta = { title: '', heading: '' };
    try {
      const page = await fetchText(started.url + route);
      meta = extractTitle(page.text);
      if (route.includes('proofreel-missing-page')) {
        journeys.push({
          id: 'not-found',
          path: route,
          title: 'Unknown path',
          reach: [`Open ${route}`],
          steps: [{ goto: route }],
          checks: [{ status: 404 }],
        });
        continue;
      }
      if (page.status >= 400) continue;
    } catch {
      // still record the route
    }
    journeys.push(journeyFor(route, meta));
  }

  await started.stop();

  return {
    version: 1,
    site: {
      name: path.basename(cwd),
      generatedAt: new Date().toISOString(),
    },
    start: {
      mode: started.plan.mode || 'auto',
    },
    viewports: {
      desktop: { width: 1280, height: 720 },
      mobile: { width: 390, height: 844 },
    },
    journeys,
  };
}

export function writeFeatureMap(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (file.endsWith('.json')) fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  else fs.writeFileSync(file, dumpYaml(data));
}
