'use strict';
// npm run demo -- <data-dir>
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { runPipeline } = require('../src/pipeline');
const { printReport } = require('../src/print');
const { openQueryService } = require('../src/query/service');
const researchQuestion = require('../src/query/research');
const { writeFixtures, BAD_INPUTS, EXPECTED_ANSWER } = require('./fixtures');

const root = path.resolve('out-demo');
const heading = (text) => console.log(`\n=== ${text} ===`);
const show = (result) => (result.status === 'ok' ? `${result.count} patients` : `REFUSED: ${result.reason}`);

async function build(dataDir, name, shift = true) {
  const out = path.join(root, name);
  await runPipeline({ dataDir, outDir: out, shift });
  return out;
}

function ask(out, filters, ledger = 'ledger.db') {
  const service = openQueryService(out, ledger);
  const result = service.count(filters);
  service.close();
  return result;
}

async function main() {
  fs.rmSync(root, { recursive: true, force: true }); // fresh query ledger for each recording
  const dataDir = process.argv[2] || process.env.DATA_DIR;

  if (dataDir) {
    heading('1. Real data folder: cleaning report');
    const out = await build(dataDir, 'real');
    printReport(out);
    heading('2. Research question');
    console.log('With date shifting:   ', show(ask(out, researchQuestion)));
    const unshifted = await build(dataDir, 'real-unshifted', false);
    console.log('Without date shifting:', show(ask(unshifted, researchQuestion)));
  } else {
    console.log('No data folder given, so only the bad-input tests run.');
  }

  heading('3. Bad input rows (invented test data)');
  const bad = await build(writeFixtures(path.join(root, 'bad-input')), 'bad');
  const db = new Database(path.join(bad, 'clinical.db'), { readonly: true });
  const find = db.prepare('SELECT file, row_number, action FROM audit WHERE reason = ?');
  console.table(BAD_INPUTS.map(({ name, reason }) => ({ 'bad input': name, ...find.get(reason), reason })));
  db.close();
  console.log(`Answer with all of them present: ${show(ask(bad, researchQuestion))} (correct: ${EXPECTED_ANSWER})`);

  heading('4. Attacks on the query API');
  console.log('Single out one patient:', show(ask(bad, { diagnosis: '1234' }, 'a.db')));
  console.log('All diabetics:         ', show(ask(bad, { diagnosis: '44054006' }, 'b.db')));
  console.log('...then 5 fewer:       ', show(ask(bad, researchQuestion, 'b.db')));
  try {
    ask(bad, { diagnosis: '44054006', patient: 'x' });
  } catch (error) {
    console.log('Unknown filter:         REJECTED:', error.message);
  }
  console.log("SQL injection as code: ", show(ask(bad, { diagnosis: "' OR 1=1 --" }, 'c.db')));

  heading('5. A folder with a missing column');
  const broken = writeFixtures(path.join(root, 'broken'));
  fs.writeFileSync(path.join(broken, 'conditions.csv'), 'START,PATIENT\n2016-01-01,x\n');
  try {
    await build(broken, 'broken-out');
  } catch (error) {
    console.log('Pipeline stopped:', error.message.replace(`${root}${path.sep}`, ''));
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
