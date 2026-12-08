import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig } from '../src/config.js';
import { STATE_HEARTBEAT_MS } from '../src/hub.js';
import { KEGS } from './helpers/fakeServer.js';
import { captureLogs, createWorld, createdDevices, settle } from './helpers/world.js';

const KEG = `ext:test-integration:keg:${KEGS[0].id}`;
const WEIGHT_KEG = `ext:test-integration:keg:${KEGS[1].id}`;
const US_KEG = `ext:test-integration:keg:${KEGS[2].id}`;
const AIRLOCK = 'ext:test-integration:airlock:00000000000000000000000000000002';

/** A world on mocked timers: the container's own timer drives the reads. */
async function timedWorld(t, options = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.UTC(2026, 11, 7, 12) });
  const world = await createWorld({ ...options, timers: true, now: () => Date.now() });
  t.after(() => world.hub.stop());
  return world;
}

async function tick(t, ms) {
  t.mock.timers.tick(ms);
  await settle();
}

test('discovery: one device per keg and per airlock, with French names by default', async () => {
  const { gladys, hub } = await createWorld();
  const devices = gladys.fake.discoveredDevices;
  assert.deepEqual(
    devices.map((device) => device.name),
    [
      'Plaato Keg Basement Tap',
      'Plaato Keg 00000a',
      'Plaato Keg 00000b',
      'Plaato Airlock Primary',
      'Plaato Airlock my airlock/2',
    ],
  );
  assert.equal(devices[0].features[0].name, 'Bière restante (%)');
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  // Nothing is published before the user adds a device.
  assert.equal(gladys.fake.states.length, 0);
  hub.stop();
});

test('the states of the devices added to Gladys', async () => {
  const { gladys, hub } = await createWorld({ created: true });
  const state = (id, key) => gladys.fake.lastState(`${id}:${key}`);
  assert.equal(state(KEG, 'percent_left'), 12);
  assert.equal(state(KEG, 'beer_left'), 3.8);
  assert.equal(state(KEG, 'last_pour'), 0);
  assert.equal(state(KEG, 'temperature'), 22.9);
  assert.equal(state(KEG, 'low'), 0, '12 % is below the 15 % default level');
  assert.equal(state(KEG, 'leak'), 0);
  assert.equal(state(KEG, 'beer'), 'IPA · 5.25 %');
  assert.equal(state(WEIGHT_KEG, 'beer_left'), 7.42);
  assert.equal(state(WEIGHT_KEG, 'low'), 1);
  assert.equal(state(WEIGHT_KEG, 'beer'), undefined, 'no beer set: no empty text');
  assert.equal(state(US_KEG, 'beer_left'), 12.3);
  assert.equal(state(US_KEG, 'leak'), 1);
  assert.equal(state(AIRLOCK, 'bpm'), 23.4);
  assert.equal(state(AIRLOCK, 'bubbles'), 48211);
  assert.equal(state(AIRLOCK, 'temperature'), 20.5);
  hub.stop();
});

test('the container reads by its own timer, without onPoll, and publishes only the changes', async (t) => {
  const { gladys, server } = await timedWorld(t, { created: true });
  const reads = () => server.requests.filter((r) => r.url.endsWith('/api/kegs')).length;
  const count = () =>
    gladys.fake.states.filter((s) => s.device_feature_external_id === `${KEG}:percent_left`).length;
  assert.equal(reads(), 1);
  await tick(t, 60_000);
  assert.equal(reads(), 2);
  assert.equal(count(), 1, 'unchanged value not sent again');
  server.setKeg(KEGS[0].id, { percent_of_beer_left: '11.000' });
  await tick(t, 60_000);
  assert.equal(gladys.fake.lastState(`${KEG}:percent_left`), 11);
  for (let elapsed = 0; elapsed < STATE_HEARTBEAT_MS; elapsed += 60_000) {
    await tick(t, 60_000);
  }
  assert.ok(count() >= 3, 'heartbeat of an unchanged value');
});

test('the polling fields follow the interval, and onPoll skips a fresh read', async () => {
  const fast = await createWorld({
    config: { server_url: 'http://192.0.2.10:8085', refresh_interval: '30' },
  });
  assert.equal(fast.gladys.fake.discoveredDevices[0].should_poll, true);
  assert.equal(fast.gladys.fake.discoveredDevices[0].poll_frequency, 30_000);
  const slow = await createWorld({
    config: { server_url: 'http://192.0.2.10:8085', refresh_interval: '300' },
  });
  assert.equal(slow.gladys.fake.discoveredDevices[0].should_poll, false);
  assert.equal(slow.gladys.fake.discoveredDevices[0].poll_frequency, undefined);

  const { gladys, server, now, hub } = await createWorld({ created: true });
  const reads = () => server.requests.filter((r) => r.url.endsWith('/api/kegs')).length;
  await gladys.fake.poll(gladys.fake.devices[0]);
  assert.equal(reads(), 1, 'read just now by the start');
  now.advance(55_000);
  await gladys.fake.poll(gladys.fake.devices[0]);
  assert.equal(reads(), 2);
  for (const world of [fast, slow]) world.hub.stop();
  hub.stop();
});

test('an offline keg publishes nothing: its last values stay old', async () => {
  const { gladys, hub, server, now } = await createWorld({
    created: true,
    server: { connected: [KEGS[1].id, KEGS[2].id] },
  });
  assert.equal(gladys.fake.lastState(`${KEG}:percent_left`), undefined);
  assert.equal(gladys.fake.lastState(`${WEIGHT_KEG}:percent_left`), 37);
  server.connected = KEGS.map((keg) => keg.id);
  now.advance(60_000);
  await hub.cycle();
  assert.equal(gladys.fake.lastState(`${KEG}:percent_left`), 12);
  hub.stop();
});

test('an older server without the connected list: every keg is taken as online', async () => {
  const { gladys, hub } = await createWorld({ created: true, server: { connected: null } });
  assert.equal(gladys.fake.lastState(`${KEG}:percent_left`), 12);
  hub.stop();
});

test('a device just added gets its states at once, and the widget is nudged', async () => {
  const { gladys, hub, server } = await createWorld();
  const [device] = createdDevices(server);
  gladys.fake.devices.push(device);
  await gladys.fake.deviceCreated(device);
  assert.equal(gladys.fake.lastState(`${KEG}:percent_left`), 12);
  assert.equal(gladys.fake.lastState(`${AIRLOCK}:bpm`), undefined, 'only that device');
  assert.deepEqual(gladys.fake.widgetRefreshes, ['plaato_overview']);
  hub.stop();
});

test('the server down: a clear status, one log line, then back', async (t) => {
  const logs = captureLogs(t);
  const { gladys, hub, server, now } = await createWorld({ created: true });
  server.failure = 'down';
  for (let i = 0; i < 3; i += 1) {
    now.advance(60_000);
    await hub.cycle();
  }
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.fr, /ne répond pas/);
  assert.deepEqual(Object.keys(gladys.fake.connectionStatus.message).sort(), [
    'de',
    'en',
    'es',
    'fr',
  ]);
  assert.equal(logs.filter((line) => /unreachable/.test(line)).length, 1);
  server.failure = null;
  now.advance(60_000);
  await hub.cycle();
  assert.deepEqual(gladys.fake.connectionStatus, { connected: true });
  assert.equal(logs.filter((line) => /reachable again/.test(line)).length, 1);
  hub.stop();
});

test('not an Open Plaato Keg server, or no address: a status that says so', async () => {
  const wrong = await createWorld({ created: true, server: {} });
  wrong.server.failure = 'html';
  wrong.now.advance(60_000);
  await wrong.hub.cycle();
  assert.match(wrong.gladys.fake.connectionStatus.message.en, /not an Open Plaato Keg server/);
  wrong.hub.stop();

  const missing = await createWorld({ config: {} });
  assert.match(missing.gladys.fake.connectionStatus.message.fr, /Saisissez l’adresse/);
  const invalid = await createWorld({ config: { server_url: 'ftp://192.0.2.10' } });
  assert.match(invalid.gladys.fake.connectionStatus.message.en, /not valid/);
});

test('a normal cycle writes nothing at the info level', async (t) => {
  const { hub, now } = await createWorld({ created: true });
  const logs = captureLogs(t);
  for (let i = 0; i < 3; i += 1) {
    now.advance(60_000);
    await hub.cycle();
  }
  assert.deepEqual(
    logs.filter((line) => !/DEBUG|debug/.test(line)),
    [],
  );
  hub.stop();
});

test('a new configuration: new names and units, a new address reconnects', async () => {
  const { gladys, hub } = await createWorld({ created: true });
  await gladys.fake.configUpdated({
    server_url: 'http://192.0.2.10:8085',
    language: 'en',
    temperature_unit: 'fahrenheit',
  });
  const keg = gladys.fake.discoveredDevices[0];
  assert.equal(keg.features[0].name, 'Beer left (%)');
  assert.equal(keg.features.find((f) => f.external_id.endsWith(':temperature')).unit, 'fahrenheit');
  assert.equal(gladys.fake.lastState(`${KEG}:temperature`), 73.2);
  await gladys.fake.configUpdated({ server_url: '' });
  assert.match(gladys.fake.connectionStatus.message.en, /Enter the address/);
  hub.stop();
});

test('a new address during a read of the old one is read at once', async () => {
  const { hub, server } = await createWorld({ created: true });
  const kegReads = () =>
    server.requests.filter((r) => r.url === 'http://192.0.2.10:8085/api/kegs').length;
  const before = kegReads();
  let release;
  const fakeFetch = server.fetch;
  hub.fetch = (url, init) =>
    String(url).startsWith('http://192.0.2.99')
      ? new Promise((resolve) => {
          release = () => resolve(new Response('[]', { status: 500 }));
        })
      : fakeFetch(url, init);
  const first = hub.reconfigure(normalizeConfig({ server_url: 'http://192.0.2.99:8085' }));
  await settle();
  const second = hub.reconfigure(normalizeConfig({ server_url: 'http://192.0.2.10:8085' }));
  await settle();
  release();
  await Promise.all([first, second]);
  assert.equal(kegReads(), before + 1, 'the new address read without waiting for the timer');
  assert.equal(hub.status, 'ok');
  hub.stop();
});
