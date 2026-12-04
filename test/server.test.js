const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequestHandler } = require('../server');

function invokeHandler(handler, { url = '/', method = 'GET' } = {}) {
  return new Promise((resolve) => {
    let status = 200;
    let headers = {};
    const chunks = [];
    const req = { url, method };
    const res = {
      writeHead(code, hdrs = {}) {
        status = code;
        headers = hdrs;
      },
      end(body) {
        if (body !== undefined) {
          chunks.push(Buffer.isBuffer(body) ? body : Buffer.from(String(body)));
        }
        resolve({
          status,
          headers,
          body: Buffer.concat(chunks).toString('utf8'),
        });
      },
    };
    handler(req, res);
  });
}

test('blocks server.js, package.json, package-lock.json, and traversal paths', async () => {
  const handler = createRequestHandler();
  const blockedUrls = [
    '/server.js',
    '/package.json',
    '/package-lock.json',
    '/.gitignore',
    '/.git/HEAD',
    '/../package.json',
    '/%2e%2e/etc/passwd',
    '/index.html%00.png',
  ];

  for (const url of blockedUrls) {
    const res = await invokeHandler(handler, { url });
    assert.ok(
      res.status === 403 || res.status === 404,
      `Expected 403 or 404 for ${url}, got ${res.status}`
    );
  }
});

test('serves allowlisted / and /index.html and /logit_lens_grid_sweep.json', async () => {
  const handler = createRequestHandler();

  const rootRes = await invokeHandler(handler, { url: '/' });
  assert.equal(rootRes.status, 200);
  assert.match(rootRes.headers['Content-Type'], /text\/html/);
  assert.match(rootRes.body, /verifyCausalCone/);
  assert.doesNotMatch(rootRes.body, /preserveDrawingBuffer:\s*true/);

  const indexQueryRes = await invokeHandler(handler, { url: '/index.html?v=1' });
  assert.equal(indexQueryRes.status, 200);

  const dataRes = await invokeHandler(handler, { url: '/logit_lens_grid_sweep.json' });
  assert.equal(dataRes.status, 200);
  assert.match(dataRes.headers['Content-Type'], /application\/json/);
});

test('causal-cone invariant holds on logit_lens_grid_sweep.json (Z < X => |delta| == 0)', () => {
  const raw = fs.readFileSync(path.join(__dirname, '..', 'logit_lens_grid_sweep.json'), 'utf8');
  const data = JSON.parse(raw);
  let checked = 0;
  let maxAbsDelta = 0;

  for (const [startKey, ends] of Object.entries(data.steered)) {
    const start = parseInt(startKey, 10);
    for (const layerValues of Object.values(ends)) {
      const limit = Math.min(start, layerValues.length, data.base.length);
      for (let z = 0; z < limit; z++) {
        const diff = Math.abs(layerValues[z] - data.base[z]);
        checked++;
        if (diff > maxAbsDelta) maxAbsDelta = diff;
      }
    }
  }

  assert.ok(checked > 0, 'Expected pre-injection points to check');
  assert.ok(maxAbsDelta <= 1e-4, `Expected |delta| <= 1e-4 for Z < X, got ${maxAbsDelta}`);
});
