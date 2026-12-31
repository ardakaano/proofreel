import path from 'node:path';
import { detectSite } from './detect.mjs';
import { installSkill } from './install.mjs';
import { startSite } from './launch.mjs';
import { defaultMapPath, generateMap, writeFeatureMap } from './map.mjs';
import { proveChange } from './prove.mjs';
import { runMap } from './run.mjs';
import { startStaticServer } from './serve.mjs';
import { parseArgs } from './util.mjs';

function help() {
  return `proofreel — map a site, drive it, prove the change

Usage:
  proofreel init [--all] [--agents] [--claude] [--cursor] [--opencode]
  proofreel doctor
  proofreel map [--out .proofreel/feature-map.yaml]
  proofreel run [--map FILE] [--journey ID]
  proofreel prove [--base REF] [--before-dir DIR] [--after-dir DIR]
  proofreel serve --dir DIR --port 4173

init installs into .agents/skills by default, or into whichever skill folder the
repo already has. Pass --all to install every supported layout.

Start overrides:
  --url URL          site is already running
  --cmd COMMAND      start command
  --dir DIR          static folder
  --port N
  --mode dev|static  Next.js override
  --rebuild          rebuild a static export
  --cwd DIR

Exit codes (prove, run):
  0  no failing checks
  1  checks failing, but none of them are new
  2  the change introduced a new failure (regression)
`;
}

function cwdOf(args) {
  return path.resolve(args.cwd || process.cwd());
}

function overridesOf(args) {
  const out = {};
  for (const key of ['url', 'cmd', 'dir', 'port', 'mode', 'rebuild', 'headed', 'base', 'map', 'out']) {
    if (args[key] !== undefined) out[key] = args[key];
  }
  if (args['before-dir']) out.beforeDir = args['before-dir'];
  if (args['after-dir']) out.afterDir = args['after-dir'];
  if (args['before-url']) out.beforeUrl = args['before-url'];
  if (args['after-url']) out.afterUrl = args['after-url'];
  return out;
}

export async function main(argv) {
  const args = parseArgs(argv);
  const command = args._[0] || 'help';
  const cwd = cwdOf(args);

  if (command === 'help' || args.help) {
    console.log(help());
    return;
  }

  if (command === 'init') {
    const copied = installSkill(cwd, {
      all: Boolean(args.all),
      cursor: Boolean(args.cursor),
      claude: Boolean(args.claude),
      opencode: Boolean(args.opencode),
      agents: Boolean(args.agents),
    });
    for (const dest of copied) console.log(`installed ${dest}`);
    console.log('next: node <skill>/scripts/main.mjs map');
    return;
  }

  if (command === 'doctor') {
    const plan = detectSite(cwd, overridesOf(args));
    console.log(JSON.stringify(plan, null, 2));
    if (plan.kind === 'unknown') process.exitCode = 1;
    return;
  }

  if (command === 'serve') {
    const dir = path.resolve(cwd, args.dir || '.');
    const port = Number(args.port || 4173);
    const started = await startStaticServer({ root: dir, port });
    console.log(`serving ${dir} on ${started.url}`);
    return;
  }

  if (command === 'map') {
    const map = await generateMap(cwd, overridesOf(args));
    const out = path.resolve(cwd, args.out || defaultMapPath(cwd));
    writeFeatureMap(out, map);
    console.log(`wrote ${out} (${map.journeys.length} journeys)`);
    return;
  }

  if (command === 'run') {
    const journeys = args.journey ? [args.journey] : [];
    const result = await runMap({
      cwd,
      overrides: overridesOf(args),
      mapFile: args.map ? path.resolve(cwd, args.map) : undefined,
      outDir: args.out ? path.resolve(cwd, args.out) : undefined,
      journeys,
    });
    console.log(`report ${result.report}`);
    if (result.summary.failed) process.exitCode = 1;
    return;
  }

  if (command === 'prove') {
    const result = await proveChange({ cwd, overrides: overridesOf(args) });
    console.log(`report ${result.report}`);
    if (result.payload.regressions) {
      console.log(`regressions: ${result.payload.regressions} (see report, exit 2)`);
      process.exitCode = 2;
    } else if (result.payload.afterFailed) {
      process.exitCode = 1;
    }
    return;
  }

  if (command === 'detect-start') {
    const started = await startSite(cwd, overridesOf(args));
    console.log(started.url);
    await started.stop();
    return;
  }

  console.error(`unknown command: ${command}`);
  console.log(help());
  process.exitCode = 1;
}

const invoked = process.argv[1] && path.basename(process.argv[1]) === 'main.mjs';
if (invoked) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err && err.stack ? err.stack : err);
    process.exit(1);
  });
}
