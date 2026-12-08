import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { KEGS } from './helpers/fakeServer.js';
import { createWorld } from './helpers/world.js';

const KEG = `ext:test-integration:keg:${KEGS[0].id}`;
const AIRLOCK = 'ext:test-integration:airlock:00000000000000000000000000000002';

test('"Test the connection" counts the kegs and airlocks, in green', async () => {
  const { gladys, hub } = await createWorld();
  const ack = await gladys.fake.action('test_connection');
  assert.equal(ack.success, true);
  assert.equal(
    ack.data.message.fr,
    'Connecté à Open Plaato Keg 0.1.97 : 3 fût(s), 2 barboteur(s).',
  );
  hub.stop();
});

test('"Test the connection" fails in red, in four languages', async () => {
  const down = await createWorld();
  down.server.failure = 'down';
  const ack = await down.gladys.fake.action('test_connection');
  assert.equal(ack.success, false);
  assert.deepEqual(Object.keys(ack.error).sort(), ['de', 'en', 'es', 'fr']);
  assert.match(ack.error.fr, /ne répond pas/);
  down.hub.stop();

  const empty = await createWorld({ config: {} });
  const ackEmpty = await empty.gladys.fake.action('test_connection');
  assert.equal(ackEmpty.success, false);
  assert.match(ackEmpty.error.fr, /Saisissez l’adresse/);

  const wrong = await createWorld();
  wrong.server.failure = 404;
  const ackWrong = await wrong.gladys.fake.action('test_connection');
  assert.equal(ackWrong.success, false);
  assert.match(ackWrong.error.en, /HTTP error/);
  wrong.hub.stop();
});

test('scene action "read a keg": the figures and a sentence in the configured language', async () => {
  const { gladys, hub } = await createWorld({ created: true });
  const ack = await gladys.fake.sceneAction('keg_report', { device: KEG });
  assert.equal(ack.success, true);
  assert.deepEqual(ack.data.outputs, {
    percent_left: 12,
    beer_left_l: 3.8,
    last_pour_l: 0,
    temperature: 22.9,
    beer: 'IPA',
    summary: 'Il reste 3,8 L d’IPA (12 %).',
  });
  hub.stop();
});

test('scene action "read a keg" fails on an airlock, an offline keg or a server down', async () => {
  const { gladys, hub, server, now } = await createWorld({ created: true });
  const airlock = await gladys.fake.sceneAction('keg_report', { device: AIRLOCK });
  assert.equal(airlock.success, false);
  assert.match(airlock.error, /pas un fût/);

  server.connected = [];
  now.advance(60_000);
  const offline = await gladys.fake.sceneAction('keg_report', { device: KEG });
  assert.equal(offline.success, false);
  assert.match(offline.error, /n’est pas connecté/);

  server.failure = 'down';
  now.advance(60_000);
  const down = await gladys.fake.sceneAction('keg_report', { device: KEG });
  assert.equal(down.success, false);
  assert.match(down.error, /ne répond pas/);
  hub.stop();
});

test('the widget: one row per device added, with the Gladys names and the alerts', async () => {
  const { gladys, hub } = await createWorld({ created: true });
  // The user renames the keg in Gladys: the SDK keeps gladys.devices up to date.
  gladys.fake.devices[0].name = 'Tireuse du garage';
  await gladys.fake.deviceUpdated(gladys.fake.devices[0]);
  const ack = await gladys.fake.widgetGet('plaato_overview', { settings: {}, language: 'fr' });
  assert.equal(ack.success, true);
  const { content } = ack.data;
  assert.deepEqual(validateWidgetContent(content), []);
  const [list] = content.components;
  assert.equal(list.type, 'card-list');
  assert.equal(list.items.length, 5);
  assert.deepEqual(list.items[0], {
    title: 'Tireuse du garage',
    subtitle: 'IPA · 3,8 L · 22,9 °C',
    badge: { text: '12 %', color: 'warning' },
  });
  assert.equal(list.items[2].badge.text, 'Fuite');
  assert.deepEqual(list.items[3].badge, { text: 'Fermente', color: 'info' });
  assert.equal(list.items[3].subtitle, '23,4 bpm · 20,5 °C');

  const kegsOnly = await gladys.fake.widgetGet('plaato_overview', {
    settings: { hide: ['airlocks'] },
    language: 'en',
  });
  assert.equal(kegsOnly.data.content.components[0].items.length, 3);
  hub.stop();
});

test('the widget without any device added, or with the server down, says so', async () => {
  const { gladys, hub, server, now } = await createWorld();
  const empty = await gladys.fake.widgetGet('plaato_overview', { settings: {}, language: 'de' });
  assert.match(empty.data.content.components[0].text, /Entdecken/);
  server.failure = 'down';
  now.advance(60_000);
  await hub.cycle();
  const down = await gladys.fake.widgetGet('plaato_overview', { settings: {}, language: 'es' });
  assert.match(down.data.content.components[0].text, /no responde/);
  hub.stop();
});
