import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { dumpYaml, loadMapFile, parseYaml } from '../skill/proofreel/scripts/yaml.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEMO = path.join(ROOT, 'examples', 'demo-map.yaml');

test('the demo feature map round-trips through dump and parse', () => {
  const map = loadMapFile(DEMO, fs, path);
  const round = parseYaml(dumpYaml(map));
  assert.deepEqual(round, map);
  assert.equal(map.journeys.length, 1);
  assert.equal(map.journeys[0].id, 'pricing');
  assert.deepEqual(map.journeys[0].steps, [{ goto: '/' }, { click: 'See pricing' }]);
});

test('scalars, lists of scalars and booleans survive', () => {
  const value = {
    version: 1,
    site: { name: 'pebble', private: true },
    viewports: { mobile: { width: 390, height: 844 } },
    journeys: [
      {
        id: 'pricing',
        path: '/pricing',
        title: 'Pricing',
        reach: ['Open /', 'Follow See pricing'],
        checks: [{ status: 200 }, { heading: 'Pricing' }, { noBrokenImages: true }, { text: 'Start free' }],
      },
    ],
  };
  assert.deepEqual(parseYaml(dumpYaml(value)), value);
});

test('strings that need quoting stay quoted', () => {
  const value = { note: 'a: b', quoted: 'hello "world"', multi: 'line' };
  const text = dumpYaml(value);
  assert.match(text, /note: "a: b"/);
  assert.deepEqual(parseYaml(text), value);
});
