import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FermentationWatcher, KegWatcher, QUIET_MS } from '../src/triggers.js';
import { KEGS } from './helpers/fakeServer.js';
import { createWorld } from './helpers/world.js';

test('keg watcher: once per level, never at start, armed again after a refill', () => {
  const watcher = new KegWatcher();
  assert.deepEqual(watcher.update(12), [], 'first reading');
  assert.deepEqual(watcher.update(9), [10]);
  assert.deepEqual(watcher.update(8), []);
  assert.deepEqual(watcher.update(4), [5]);
  assert.deepEqual(watcher.update(100), []);
  assert.deepEqual(watcher.update(28), [30]);
  assert.deepEqual(watcher.update(null), []);
});

test('fermentation watcher: active first, then quiet for two hours, once', () => {
  const watcher = new FermentationWatcher([2]);
  let now = 0;
  assert.deepEqual(watcher.update(1, now), [], 'never active: nothing');
  now += QUIET_MS;
  assert.deepEqual(watcher.update(1, now), []);
  assert.deepEqual(watcher.update(20, now), []);
  assert.deepEqual(watcher.update(1.5, (now += 60_000)), []);
  assert.deepEqual(watcher.update(3, (now += QUIET_MS)), [], 'a burst resets the quiet time');
  assert.deepEqual(watcher.update(1, (now += 60_000)), []);
  assert.deepEqual(watcher.update(0.5, (now += QUIET_MS)), [2]);
  assert.deepEqual(watcher.update(0.1, now + QUIET_MS), [], 'once');
});

test('the hub fires the keg trigger with the beer and what is left', async () => {
  const { gladys, hub, server, now } = await createWorld({ created: true });
  server.setKeg(KEGS[0].id, { percent_of_beer_left: '9.000', amount_left: '1.700' });
  now.advance(60_000);
  await hub.cycle();
  assert.deepEqual(gladys.fake.sceneEvents, [
    {
      key: 'keg_almost_empty',
      data: {
        device: `ext:test-integration:keg:${KEGS[0].id}`,
        threshold: '10',
        percent_left: 9,
        beer_left_l: 1.7,
        beer: 'IPA · 5.25 %',
      },
    },
  ]);
  hub.stop();
});

test('the hub fires "fermentation finished" after two quiet hours', async () => {
  const { gladys, hub, server, now } = await createWorld({ created: true });
  const id = '00000000000000000000000000000002';
  server.setAirlock(id, { bubbles_per_min: '0.6' });
  for (let elapsed = 0; elapsed <= QUIET_MS; elapsed += 30 * 60_000) {
    now.advance(30 * 60_000);
    await hub.cycle();
  }
  const keys = gladys.fake.sceneEvents.map((event) => event.data.threshold);
  // 23.4 bpm armed every level up to 10; below 1 bpm for two hours ends them all.
  assert.deepEqual(keys, ['1', '2', '3', '5', '10']);
  assert.equal(gladys.fake.sceneEvents[0].key, 'fermentation_finished');
  assert.equal(gladys.fake.sceneEvents[0].data.bubbles_per_minute, 0.6);
  hub.stop();
});
