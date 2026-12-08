// -----------------------------------------------------------------------------
// A connected test world: the SDK's fake Gladys, the integration's real
// wiring (src/app.js) and the fake Open Plaato Keg server.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { normalizeConfig } from '../../src/config.js';
import { AIRLOCK, KEG, buildDevice } from '../../src/devices.js';
import { parseAirlock, parseKeg } from '../../src/model.js';
import { CONFIG, createServer } from './fakeServer.js';

// 2026-12-07 12:00:00 UTC: a fixed clock, no test depends on the date of the day.
export const NOW = Date.UTC(2026, 11, 7, 12, 0, 0);

/** The devices Gladys would hold once the user added every keg and airlock. */
export function createdDevices(server, rawConfig = CONFIG) {
  const probe = createFakeGladys();
  const config = normalizeConfig(rawConfig);
  return [
    ...server.kegs.map((raw) => buildDevice(probe, KEG, parseKeg(raw, config), config)),
    ...server.airlocks.map((raw) => buildDevice(probe, AIRLOCK, parseAirlock(raw, config), config)),
  ];
}

/** A controllable clock. */
export function clock(start = NOW) {
  let current = start;
  const now = () => current;
  now.advance = (ms) => {
    current += ms;
  };
  return now;
}

/**
 * @param {object} [options]
 * @param {object} [options.config] raw configuration
 * @param {boolean} [options.created] every device added to Gladys
 * @param {object} [options.server] options of createServer
 * @param {() => number} [options.now]
 * @param {boolean} [options.timers]
 * @param {boolean} [options.connect]
 */
export async function createWorld(options = {}) {
  const server = createServer(options.server);
  const config = options.config ?? { ...CONFIG };
  const now = options.now ?? clock();
  const gladys = createFakeGladys({
    config,
    devices: options.created ? createdDevices(server, config) : [],
  });
  const app = registerHandlers(gladys, {
    fetch: server.fetch,
    timers: options.timers ?? false,
    now,
  });
  if (options.connect !== false) {
    await gladys.connect();
  }
  return { gladys, app, hub: app.hub, server, now };
}

/** Capture what the loggers write (the SDK logger writes through console). */
export function captureLogs(t) {
  const lines = [];
  for (const stream of ['log', 'info', 'warn', 'error', 'debug']) {
    t.mock.method(console, stream, (...args) => lines.push(args.join(' ')));
  }
  return lines;
}

/** Let the work started by a fired timer run to its end. */
export async function settle() {
  for (let i = 0; i < 50; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}
