#!/usr/bin/env node
'use strict';
const path = require('path');
const { parseArgs } = require('util');
const { runPipeline } = require('./pipeline');
const { printReport } = require('./print');
const { openQueryService } = require('./query/service');
const researchQuestion = require('./query/research');

const USAGE = `Usage: node src/index.js --data-dir <folder> [--out <folder>] [--no-shift] [--serve] [--port 3000]`;

async function main() {
  const { values } = parseArgs({
    options: {
      'data-dir': { type: 'string' },
      out: { type: 'string', default: 'out' },
      'no-shift': { type: 'boolean', default: false },
      serve: { type: 'boolean', default: false },
      port: { type: 'string', default: '3000' },
    },
  });
  if (!values['data-dir']) throw new Error(USAGE);
  const outDir = path.resolve(values.out);

  console.time('Pipeline time');
  await runPipeline({ dataDir: values['data-dir'], outDir, shift: !values['no-shift'] });
  console.timeEnd('Pipeline time');
  printReport(outDir);

  const service = openQueryService(outDir);
  const answer = service.count(researchQuestion);
  service.close();
  console.log('\nResearch question:',
    answer.status === 'ok' ? `${answer.count} patients` : `refused (${answer.reason})`);

  if (values.serve) require('./api/server').serve(outDir, Number(values.port));
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
