#!/usr/bin/env node
import { main } from '../skill/proofreel/scripts/main.mjs';

main(process.argv.slice(2)).catch((err) => {
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});
