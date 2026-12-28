'use strict';
const path = require('node:path');
const express = require('express');
const { openQueryService } = require('../query/service');
const { QueryError } = require('../query/cohort');

const publicHtmlPath = path.join(process.cwd(), 'public', 'index.html');

function createApp(service) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4kb' }));

  app.get(['/', '/index.html'], (req, res) => {
    res.type('html').sendFile(publicHtmlPath);
  });

  app.post('/count', (req, res) => {
    const result = service.count(req.body);
    res.status(result.status === 'ok' ? 200 : 403).json(result);
  });

  app.use((req, res) => res.status(404).json({ status: 'error', reason: 'Only POST /count exists.' }));
  // Never echo internal details or request bodies back to the caller.
  app.use((error, req, res, next) => {
    const known = error instanceof QueryError;
    const status = known ? 400 : error.status || 500;
    res.status(status).json({ status: 'error', reason: known ? error.message : 'Bad request.' });
  });
  return app;
}

function serve(outDir, port) {
  const app = createApp(openQueryService(outDir));
  const host = process.env.HOST || '0.0.0.0';
  const listenPort = Number(process.env.PORT || port || 3000);
  app.listen(listenPort, host, () =>
    console.log(`Query API on http://${host}:${listenPort}/count`)
  );
}

module.exports = { createApp, serve };