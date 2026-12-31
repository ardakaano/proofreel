import fs from 'node:fs';
import path from 'node:path';
import { startSite } from './launch.mjs';
import { defaultMapPath, generateMap, readFeatureMap, writeFeatureMap } from './map.mjs';
import { toMp4 } from './media.mjs';
import { ensureBrowser, loadPlaywright } from './playwright-loader.mjs';
import { findChrome, ensureDir, stamp } from './util.mjs';
import { writeRunReport } from './report.mjs';

function sameOrigin(url, base) {
  try {
    return new URL(url).origin === new URL(base).origin;
  } catch {
    return false;
  }
}

async function clickByName(page, name) {
  const candidates = [
    page.getByRole('link', { name, exact: false }),
    page.getByRole('button', { name, exact: false }),
    page.getByText(name, { exact: false }),
  ];
  for (const locator of candidates) {
    if ((await locator.count()) > 0) {
      await locator.first().click();
      return;
    }
  }
  throw new Error(`could not click "${name}"`);
}

async function applyStep(page, base, step) {
  if (typeof step === 'string') {
    await page.goto(new URL(step, base).href, { waitUntil: 'domcontentloaded' });
    return;
  }
  if (step.goto) {
    const response = await page.goto(new URL(step.goto, base).href, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    return response;
  }
  if (step.click) await clickByName(page, step.click);
  if (step.fill) {
    const [label, value] = Object.entries(step.fill)[0];
    await page.getByLabel(label).fill(String(value));
  }
  if (step.press) await page.keyboard.press(step.press);
  if (step.waitFor) await page.locator(step.waitFor).first().waitFor({ timeout: 8000 });
  if (step.expectText) {
    await page.getByText(step.expectText, { exact: false }).first().waitFor({ timeout: 8000 });
  }
  return null;
}

async function collectPageFacts(page) {
  return page.evaluate(() => {
    const images = [...document.images].map((img) => ({
      src: img.currentSrc || img.src,
      broken: !img.complete || img.naturalWidth === 0,
    }));
    const overflow = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
    const heading = document.querySelector('h1') ? document.querySelector('h1').innerText.trim() : '';
    return {
      title: document.title,
      heading,
      images,
      overflow,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    };
  });
}

function expectedStatus(journey) {
  const check = (journey.checks || []).find((item) => item && typeof item === 'object' && 'status' in item);
  return check ? Number(check.status) : 200;
}

async function runJourney(browser, base, journey, viewport, outDir, label) {
  const videoDir = path.join(outDir, 'video-raw', `${journey.id}-${label}`);
  ensureDir(videoDir);
  const context = await browser.newContext({
    viewport,
    recordVideo: { dir: videoDir, size: viewport },
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const where = msg.location() && msg.location().url ? msg.location().url : '';
      consoleErrors.push(where ? `${msg.text()} (${where})` : msg.text());
    }
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('requestfailed', (req) => {
    failedRequests.push({ url: req.url(), error: req.failure() ? req.failure().errorText : 'failed' });
  });
  page.on('response', (res) => {
    if (res.status() >= 400 && sameOrigin(res.url(), base)) {
      failedRequests.push({ url: res.url(), status: res.status() });
    }
  });

  const issues = [];
  let status = null;
  try {
    const steps = journey.steps && journey.steps.length ? journey.steps : [{ goto: journey.path || '/' }];
    for (const step of steps) {
      const response = await applyStep(page, base, step);
      if (response) status = response.status();
    }
    await page.waitForTimeout(400);
    await page.evaluate(async () => {
      const height = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
      const step = Math.max(180, Math.floor(window.innerHeight * 0.7));
      for (let y = 0; y < height; y += step) {
        window.scrollTo(0, y);
        await new Promise((resolve) => setTimeout(resolve, 180));
      }
      window.scrollTo(0, 0);
    });
    await page.waitForTimeout(300);
    const facts = await collectPageFacts(page);
    const want = expectedStatus(journey);
    if (status !== null && status !== want) issues.push(`status ${status}, expected ${want}`);

    for (const check of journey.checks || []) {
      if (check.heading && facts.heading !== check.heading && !facts.heading.includes(check.heading)) {
        issues.push(`heading "${facts.heading}" does not include "${check.heading}"`);
      }
      if (check.title && !facts.title.includes(check.title)) {
        issues.push(`title "${facts.title}" does not include "${check.title}"`);
      }
      if (check.text) {
        const body = await page.locator('body').innerText();
        if (!body.includes(check.text)) issues.push(`missing text "${check.text}"`);
      }
      if (check.selector && (await page.locator(check.selector).count()) === 0) {
        issues.push(`missing selector ${check.selector}`);
      }
    }

    const broken = facts.images.filter((img) => img.broken);
    if (broken.length) issues.push(`broken images: ${broken.map((img) => img.src).join(', ')}`);
    if (label === 'mobile' && facts.overflow) {
      issues.push(`mobile overflow: scrollWidth ${facts.scrollWidth} > clientWidth ${facts.clientWidth}`);
    }

    const unexpectedConsole = consoleErrors.filter((text) => {
      if (/favicon\.ico/.test(text)) return false;
      if (want === 404 && /404/.test(text)) return false;
      return true;
    });
    if (unexpectedConsole.length) issues.push(`console errors: ${unexpectedConsole.join(' | ')}`);
    if (pageErrors.length) issues.push(`page errors: ${pageErrors.join(' | ')}`);

    const unexpectedFails = failedRequests.filter((item) => {
      if (want === 404 && item.status === 404) return false;
      if (item.url && /\/favicon\.ico(?:\?|$)/.test(item.url)) return false;
      return sameOrigin(item.url, base);
    });
    if (unexpectedFails.length) {
      issues.push(
        `failed requests: ${unexpectedFails
          .map((item) => `${item.status || item.error} ${item.url}`)
          .join(', ')}`,
      );
    }

    const shot = path.join(outDir, 'screenshots', `${journey.id}-${label}.png`);
    ensureDir(path.dirname(shot));
    await page.screenshot({ path: shot, fullPage: true });

    await context.close();
    const raw = fs.readdirSync(videoDir).find((name) => name.endsWith('.webm'));
    let video = null;
    if (raw) {
      const mp4 = path.join(outDir, 'videos', `${journey.id}-${label}.mp4`);
      ensureDir(path.dirname(mp4));
      video = await toMp4(path.join(videoDir, raw), mp4);
    }
    return {
      id: journey.id,
      viewport: label,
      status,
      issues,
      screenshot: shot,
      video,
      consoleErrors,
      failedRequests,
    };
  } catch (err) {
    issues.push(err && err.message ? err.message : String(err));
    const shot = path.join(outDir, 'screenshots', `${journey.id}-${label}.png`);
    ensureDir(path.dirname(shot));
    try {
      await page.screenshot({ path: shot, fullPage: true });
    } catch {
      // screenshot is best-effort
    }
    await context.close();
    return {
      id: journey.id,
      viewport: label,
      status,
      issues,
      screenshot: existsSafe(shot) ? shot : null,
      video: null,
      consoleErrors,
      failedRequests,
    };
  }
}

function existsSafe(file) {
  try {
    fs.accessSync(file);
    return true;
  } catch {
    return false;
  }
}

export async function runMap({ cwd, overrides = {}, mapFile, outDir, journeys }) {
  const started = await startSite(cwd, overrides);
  let mapPath = mapFile || defaultMapPath(cwd);
  let map;
  if (mapFile || fs.existsSync(mapPath)) map = readFeatureMap(mapPath);
  else {
    map = await generateMap(cwd, { ...overrides, url: started.url });
    writeFeatureMap(mapPath, map);
  }

  const selected = journeys && journeys.length
    ? map.journeys.filter((item) => journeys.includes(item.id))
    : map.journeys;

  const playwright = await loadPlaywright(cwd);
  await ensureBrowser(playwright);
  const chrome = findChrome();
  const browser = await playwright.chromium.launch({
    headless: overrides.headed ? false : true,
    executablePath: chrome || undefined,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  const runDir = outDir || path.join(cwd, '.proofreel', 'runs', stamp());
  ensureDir(runDir);
  const results = [];
  const viewports = map.viewports || {
    desktop: { width: 1280, height: 720 },
    mobile: { width: 390, height: 844 },
  };

  try {
    for (const journey of selected) {
      for (const [label, viewport] of Object.entries(viewports)) {
        const result = await runJourney(browser, started.url, journey, viewport, runDir, label);
        results.push(result);
        const mark = result.issues.length ? 'FAIL' : 'ok';
        console.log(`${mark}  ${journey.id}  ${label}${result.issues.length ? `  ${result.issues[0]}` : ''}`);
      }
    }
  } finally {
    await browser.close();
    await started.stop();
  }

  const summary = {
    url: started.url,
    map: mapPath,
    results,
    failed: results.filter((item) => item.issues.length).length,
  };
  fs.writeFileSync(path.join(runDir, 'results.json'), `${JSON.stringify(summary, null, 2)}\n`);
  const report = writeRunReport(runDir, summary, map);
  return { runDir, report, summary, map };
}
