const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { createApp } = require('../server');

const index = '<!doctype html><title>Financial Valuation Tool</title>';
const script = 'window.valuationApp = true;';

async function serve(t, withBuild) {
  const build = mkdtempSync(join(tmpdir(), 'valuation-build-'));
  t.after(() => rmSync(build, { recursive: true, force: true }));
  if (withBuild) {
    writeFileSync(join(build, 'index.html'), index);
    mkdirSync(join(build, 'static'));
    writeFileSync(join(build, 'static', 'main.js'), script);
  }
  const server = createApp(build).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  return (path, options) => fetch(`http://127.0.0.1:${server.address().port}${path}`, options);
}

test('serves the React entry point and assets without replacing API or asset errors', async t => {
  const get = await serve(t, true);
  for (const path of ['/', '/workspace/valuation']) {
    const response = await get(path);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/html/);
    assert.equal(await response.text(), index);
  }

  const asset = await get('/static/main.js');
  assert.equal(asset.status, 200);
  assert.equal(await asset.text(), script);

  const health = await get('/health');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'Backend is running!' });

  const invalid = await get('/api/search');
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).code, 'INVALID_REQUEST');

  const keys = await get('/test-keys');
  assert.equal(keys.status, 200);
  assert.equal(typeof (await keys.json()).groq_key_exists, 'boolean');

  for (const [path, options] of [
    ['/api'],
    ['/api/unknown'],
    ['/static/missing.js'],
    ['/workspace/valuation', { method: 'POST' }]
  ]) {
    const response = await get(path, options);
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), { error: 'Not found', code: 'NOT_FOUND' });
  }
});

test('continues to run as an API without a React build', async t => {
  const get = await serve(t, false);
  const root = await get('/');
  assert.equal(root.status, 200);
  assert.deepEqual(await root.json(), { status: 'Backend is running!' });
  const missing = await get('/workspace/valuation');
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).code, 'NOT_FOUND');
});
