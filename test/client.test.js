import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlaatoClient, PlaatoError } from '../src/server.js';
import { createServer } from './helpers/fakeServer.js';

const client = (server, url = 'http://192.0.2.10:8085') =>
  new PlaatoClient({ baseUrl: new URL(url), fetch: server.fetch });

test('reads the kegs, the connected kegs, the airlocks and the version', async () => {
  const server = createServer();
  const api = client(server);
  assert.equal((await api.kegs()).length, 3);
  assert.equal((await api.connectedKegs()).length, 3);
  assert.equal((await api.airlocks()).length, 2);
  assert.equal(await api.alive(), '0.1.97');
  assert.deepEqual(
    server.requests.map((request) => request.url),
    [
      'http://192.0.2.10:8085/api/kegs',
      'http://192.0.2.10:8085/api/kegs/connected',
      'http://192.0.2.10:8085/api/airlocks',
      'http://192.0.2.10:8085/api/alive',
    ],
  );
});

test('an older server: no connected list (null), no airlocks ([])', async () => {
  const api = client(createServer({ connected: null, airlockRoutes: false }));
  assert.equal(await api.connectedKegs(), null);
  assert.deepEqual(await api.airlocks(), []);
});

test('credentials of the address travel in a header, never in the URL nor the errors', async () => {
  const server = createServer();
  const api = client(server, 'http://brewer:s3cret@192.0.2.10:8085/plaato/');
  await api.kegs();
  assert.equal(server.requests[0].url, 'http://192.0.2.10:8085/plaato/api/kegs');
  assert.equal(
    server.requests[0].headers.authorization,
    `Basic ${Buffer.from('brewer:s3cret').toString('base64')}`,
  );
  server.failure = 'down';
  const err = await api.kegs().catch((error) => error);
  assert.ok(err instanceof PlaatoError);
  assert.equal(err.kind, 'network');
  assert.doesNotMatch(err.message, /s3cret|brewer|192\.0\.2\.10/);
});

test('the failures are told apart: network, timeout, HTTP, not JSON', async () => {
  const server = createServer();
  const api = client(server);
  const kind = async () => (await api.kegs().catch((error) => error)).kind;
  server.failure = 'down';
  assert.equal(await kind(), 'network');
  server.failure = 'timeout';
  assert.equal(await kind(), 'network');
  server.failure = 500;
  assert.equal(await kind(), 'http');
  server.failure = 'html';
  assert.equal(await kind(), 'format');
  server.failure = null;
  server.kegs = { not: 'a list' };
  assert.equal(await kind(), 'format');
});

test('the version: JSON on recent servers, plain text on older ones', async () => {
  const server = createServer();
  assert.equal(await client(server).alive(), '0.1.97');
  server.fetch = async () => new Response('0.1.50\n', { status: 200 });
  assert.equal(await client(server).alive(), '0.1.50');
});

test('a lone "%" in the password is kept as typed', async () => {
  const server = createServer();
  const api = client(server, 'http://u:pa%ss@192.0.2.10:8085');
  await api.kegs();
  assert.equal(
    server.requests[0].headers.authorization,
    `Basic ${Buffer.from('u:pa%ss').toString('base64')}`,
  );
});
