// Checks that normalize.js (used for CSV uploads in the browser) cleans data exactly like
// scripts/normalize.py. Run after changing either file:
//
//   python3 scripts/normalize.py && node scripts/check_normalizer.mjs
//
// 1. data/raw/*.csv through normalize.js must equal data/placements.json, field for field.
// 2. data/placements_clean.csv (a different column layout) must read back to the same records.
// 3. A few messy hand-written rows must parse to the expected values.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import N from '../normalize.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const expected = N.fromPayload(JSON.parse(readFileSync(join(ROOT, 'data/placements.json'), 'utf8')));
let failures = 0;
const fail = (msg) => { failures++; if (failures <= 25) console.error(`  ✗ ${msg}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function compare(label, got) {
  if (got.length !== expected.length) fail(`${label}: ${got.length} records, expected ${expected.length}`);
  const n = Math.min(got.length, expected.length);
  let bad = 0;
  for (let i = 0; i < n; i++) {
    for (const k of N.FIELDS) {
      const a = got[i][k], b = expected[i][k];
      const eq = k === 'flags' ? same([...a].sort(), [...b].sort()) : same(a, b);
      if (!eq) { bad++; fail(`${label} row ${i} (${expected[i].company}, ${expected[i].date}) ${k}: got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); }
    }
  }
  console.log(`${bad || got.length !== expected.length ? '✗' : '✓'} ${label}: ${got.length} records, ${bad} mismatched fields`);
}

// 1. raw exports
const rawDir = join(ROOT, 'data/raw');
const raw = [];
for (const file of readdirSync(rawDir).filter((f) => f.endsWith('.csv')).sort()) {
  const rep = N.processFile({ name: file, text: readFileSync(join(rawDir, file), 'utf8') });
  if (rep.error || rep.format !== 'raw') fail(`${file}: ${rep.error || `read as ${rep.format}`}`);
  raw.push(...rep.records);
}
compare('raw exports → normalize.js', N.finalize(raw).records);

// payload must be byte-identical to what normalize.py wrote (apart from the build date)
const py = JSON.parse(readFileSync(join(ROOT, 'data/placements.json'), 'utf8'));
delete py.generated;
const js = N.toPayload(N.finalize(raw).records);
console.log(`${same(js, py) ? '✓' : '✗'} compact JSON identical to data/placements.json`);
if (!same(js, py)) fail('compact JSON differs');

// 2. the cleaned CSV, read by column name
const clean = N.processFile({ name: 'placements_clean.csv', text: readFileSync(join(ROOT, 'data/placements_clean.csv'), 'utf8') });
if (clean.error || clean.format !== 'columns') fail(`placements_clean.csv: ${clean.error || clean.format}`);
compare('placements_clean.csv → normalize.js', N.finalize(clean.records).records);

// 3. hand-written edge cases
const messy = [
  'Year;Organisation;Date of drive;Job Title;Tier;Package;Cut off;Registered;Offers',
  '2027;  ACME   TECHNOLOGIES PVT LTD ;5/8/2026;software developer intern;Dream;"₹12,00,000";7.5 CGPA;1,204;12',
  '2027;Beta Labs;2026-09-31;Data Analyst;Super Dream;6-8 LPA;70%;40;55',
  ';Gamma Corp;12 Oct 2026;GET;Core;NA;;;',
].join('\n');
const first = N.processFile({ name: 'messy.csv', text: messy });
const m = N.processFile({ name: 'messy.csv', text: messy, year: 2027 });
const [a = {}, b = {}, c = {}] = m.records;
const checks = [
  ['semicolon file read by column name', m.format === 'columns' && m.records.length === 3],
  ['company cleaned', a.company === 'ACME Technologies Pvt Ltd'],
  ['day-first date', a.date === '2026-08-05'],
  ['rupees → LPA', a.ctc === 12 && a.ctcLabel === '12'],
  ['CGPA cutoff flagged, not guessed', a.elig === null && a.flags.includes('Eligibility unreadable in source')],
  ['thousands separator in counts', a.applied === 1204 && a.selected === 12],
  ['tier name gives level', a.level === 4 && b.level === 3],
  ['intern detected from role', a.intern === true && b.intern === false],
  ['impossible date flagged', b.date === null && b.flags.includes('Visit date unreadable in source')],
  ['CTC range', b.ctc === 6 && b.ctcLabel === '6–8'],
  ['selected > applied dropped', b.selected === null && b.flags.includes('Selected count exceeds applied in source')],
  ['a blank Batch cell asks for a year, then uses it', first.needsYear && !first.records.length && c.year === 2027],
  ['missing counts flagged', c.applied === null && c.flags.includes('Applied & selected counts missing in source')],
  ['NA CTC = not disclosed', c.ctc === null && c.flags.includes('CTC not disclosed')],
];
const noYear = N.processFile({ name: 'drives.csv', text: 'Company,Date,Role\nX,01-02-2026,SDE\n' });
checks.push(['asks for the batch when none is given', noYear.needsYear && noYear.guessYear === 2026 && !noYear.records.length]);
checks.push(['xlsx refused with advice', !!N.processFile({ name: 'a.xlsx', text: 'PK\u0003\u0004' }).error]);
checks.push(['no company column refused', !!N.processFile({ name: 'x.csv', text: 'Role,CTC\nSDE,5\n' }).error]);
const tpl = N.processFile({ name: 'template.csv', text: N.TEMPLATE });
checks.push(['template reads cleanly', !tpl.error && tpl.records.length === 3 && tpl.records[2].ctc === null && tpl.records[1].ctc === 6.5]);
for (const [name, ok] of checks) { if (!ok) fail(`edge case: ${name}`); }
console.log(`${checks.every(([, ok]) => ok) ? '✓' : '✗'} ${checks.length} edge cases`);

if (failures) { console.error(`\n${failures} problem(s)`); process.exit(1); }
console.log('\nnormalize.js matches normalize.py');
