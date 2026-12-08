// -----------------------------------------------------------------------------
// A fake Open Plaato Keg server, faithful to its HTTP router
// (lib/open_plaato_keg/http_router.ex of DarkJaeger/open-plaato-keg): the same
// routes, the same JSON (every value a string), a 404 `{ "error": "not_found" }`
// for an unknown keg id, `/api/alive` in plain text. Served through an
// injected fetch: the tests never touch the network.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';

export const KEGS = JSON.parse(readFileSync(new URL('../fixtures/kegs.json', import.meta.url)));
export const AIRLOCKS = JSON.parse(
  readFileSync(new URL('../fixtures/airlocks.json', import.meta.url)),
);
export const BASE = 'http://192.0.2.10:8085';
export const CONFIG = { server_url: BASE };

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

/**
 * @param {object} [options]
 * @param {object[]} [options.kegs]
 * @param {object[]} [options.airlocks]
 * @param {string[] | null} [options.connected] null: an older server without the route
 * @param {boolean} [options.airlockRoutes] false: an older server without airlocks
 */
export function createServer(options = {}) {
  const server = {
    kegs: structuredClone(options.kegs ?? KEGS),
    airlocks: structuredClone(options.airlocks ?? AIRLOCKS),
    connected:
      options.connected === undefined
        ? (options.kegs ?? KEGS).map((keg) => keg.id)
        : options.connected,
    airlockRoutes: options.airlockRoutes ?? true,
    /** 'down' | 'timeout' | 'html' | a status code | null */
    failure: null,
    requests: [],
    /** Sets one value of a keg, as a pin update would. */
    setKeg(id, values) {
      Object.assign(
        server.kegs.find((keg) => keg.id === id),
        values,
      );
    },
    setAirlock(id, values) {
      Object.assign(
        server.airlocks.find((airlock) => airlock.id === id),
        values,
      );
    },
    async fetch(url, init = {}) {
      // A reverse-proxy prefix (/plaato) is served like the root.
      const pathname = new URL(url).pathname.replace(/^\/plaato(?=\/)/, '');
      server.requests.push({ url: String(url), headers: init.headers ?? {} });
      if (server.failure === 'down') {
        throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
      }
      if (server.failure === 'timeout') {
        throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
      }
      if (server.failure === 'html') {
        return new Response('<html>Gladys</html>', { status: 200 });
      }
      if (typeof server.failure === 'number') {
        return json(server.failure, { error: 'boom' });
      }
      if (pathname === '/api/alive') {
        return json(200, { status: 'ok', version: '0.1.97' });
      }
      if (pathname === '/api/kegs') {
        return json(200, server.kegs);
      }
      if (pathname === '/api/kegs/connected') {
        // An older server routes it to /api/kegs/:id: an unknown keg.
        return server.connected === null
          ? json(404, { error: 'not_found' })
          : json(200, server.connected);
      }
      if (pathname === '/api/airlocks' && server.airlockRoutes) {
        return json(200, server.airlocks);
      }
      return new Response('Not found', { status: 404 });
    },
  };
  server.fetch = server.fetch.bind(server);
  return server;
}
