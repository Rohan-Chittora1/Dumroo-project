'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { runPipeline } = require('../src/pipeline');
const { openQueryService } = require('../src/query/service');
const { openGuard } = require('../src/query/guard');
const { createApp } = require('../src/api/server');
const research = require('../src/query/research');
const { writeFixtures, BAD_INPUTS, EXPECTED_ANSWER } = require('../demo/fixtures');
const { rawAnswer } = require('./verify');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clinical-'));
const data = path.join(tmp, 'data');
const out = path.join(tmp, 'out');
let db;

before(async () => {
  writeFixtures(data);
  await runPipeline({ dataDir: data, outDir: out });
  db = new Database(path.join(out, 'clinical.db'), { readonly: true });
});
after(() => { db.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const ask = (filters, ledger) => {
  const service = openQueryService(out, ledger);
  try { return service.count(filters); } finally { service.close(); }
};

test('answers the research question despite the bad rows', () => {
  assert.deepStrictEqual(ask(research, 'l1.db'), { status: 'ok', count: EXPECTED_ANSWER });
});

test('every bad input is recorded with its reason', () => {
  const find = db.prepare('SELECT COUNT(*) FROM audit WHERE reason = ?').pluck();
  for (const { name, reason } of BAD_INPUTS) assert.ok(find.get(reason) >= 1, name);
});

test('date shifting does not change the answer', async () => {
  const plain = path.join(tmp, 'plain');
  await runPipeline({ dataDir: data, outDir: plain, shift: false });
  const service = openQueryService(plain);
  assert.strictEqual(service.count(research).count, EXPECTED_ANSWER);
  service.close();
});

test('matches the independent check on clean data', async () => {
  const clean = writeFixtures(path.join(tmp, 'clean'), { withBadInputs: false });
  // The checker ignores units; the one mmol/mol value (48) is above 5.7 either way.
  assert.strictEqual(await rawAnswer(clean), EXPECTED_ANSWER);
});

test('no identifier appears in any output file', () => {
  const secrets = /fake-patient-|999-00-|Zelda|Quill|Invented Test Lane|S99\d{4}|X99\d{4}X/;
  for (const file of ['clinical.db', 'audit.csv', 'report.json']) {
    assert.doesNotMatch(fs.readFileSync(path.join(out, file), 'latin1'), secrets, file);
  }
});

test('dates of one patient move by one shared offset', () => {
  const gaps = db.prepare(`SELECT DISTINCT julianday(m.start_date) - julianday(c.start_date)
    FROM medications m JOIN conditions c USING (patient_id) WHERE c.code = '44054006'`).pluck().all();
  assert.deepStrictEqual(gaps, [254]); // 2014-05-01 to 2015-01-10
});

test('refuses small cohorts and differencing', () => {
  assert.strictEqual(ask({ diagnosis: '1234' }, 'l2.db').status, 'refused');
  assert.strictEqual(ask({ diagnosis: '44054006' }, 'l3.db').status, 'ok');
  assert.strictEqual(ask(research, 'l3.db').status, 'refused');
  assert.strictEqual(ask({ diagnosis: '44054006' }, 'l3.db').status, 'ok'); // repeats are fine
});

test('guard compares members, not only totals', () => {
  const guard = openGuard(path.join(tmp, 'guard.db'));
  const range = (from, to) => Array.from({ length: to - from }, (_, i) => `p${from + i}`);
  assert.strictEqual(guard.admit({ q: 1 }, range(0, 40)), true);
  assert.strictEqual(guard.admit({ q: 2 }, range(100, 142)), true); // similar size, unrelated
  assert.strictEqual(guard.admit({ q: 3 }, range(1, 41)), false); // same size, one swapped
  guard.close();
});

test('API returns counts only and rejects unknown filters', async () => {
  const service = openQueryService(out, 'api.db');
  const server = createApp(service).listen(0);
  const post = async (body) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/count`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    return [res.status, await res.json()];
  };
  assert.deepStrictEqual(await post(JSON.stringify(research)),
    [200, { status: 'ok', count: EXPECTED_ANSWER }]);
  assert.strictEqual((await post('{"diagnosys":"1"}'))[0], 400);
  assert.strictEqual((await post('not json'))[0], 400);
  server.close();
  service.close();
});
