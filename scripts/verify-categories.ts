// Dev-only sanity check for category search expressions.
//
//   npm run verify-categories
//
// Hits XIVAPI once per category and prints how many items each search
// expression matches. A category that returns 0 has a typo'd or stale search
// expression — catch it here, before it ships a dead category to users.
//
// Not a unit test: it depends on the live XIVAPI and so lives outside the
// Vitest suite. Exit code is non-zero if any category returns 0 items.

import { CATEGORIES } from '../src/data/presets';
import { searchItems } from '../src/lib/xivapi';

// Cap per category — we only need to know it's non-empty and get a ballpark.
// "All marketable" matches tens of thousands; the cap keeps the run quick.
const PROBE_LIMIT = 200;

async function main() {
  let failures = 0;
  console.log(`Verifying ${CATEGORIES.length} categories against XIVAPI…\n`);

  for (const c of CATEGORIES) {
    try {
      const items = await searchItems(c.search, PROBE_LIMIT);
      const count = items.length;
      const atLeast = count >= PROBE_LIMIT ? `${count}+` : `${count}`;
      const status = count > 0 ? 'ok ' : 'ZERO';
      console.log(`  [${status}] ${c.id.padEnd(16)} ${atLeast.padStart(5)}  ${c.search}`);
      if (count === 0) {
        failures++;
        if (items[0]) console.log(`         e.g. ${items[0].Name}`);
      } else {
        console.log(`         e.g. ${items[0].Name}`);
      }
    } catch (err) {
      failures++;
      console.log(`  [ERR ] ${c.id.padEnd(16)}        ${c.search}`);
      console.log(`         ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  console.log('');
  if (failures > 0) {
    console.error(`✗ ${failures} categ/ies returned no items — fix their search expressions.`);
    process.exit(1);
  }
  console.log('✓ All categories return items.');
}

main();
