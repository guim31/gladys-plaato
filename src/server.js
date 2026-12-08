// -----------------------------------------------------------------------------
// HTTP client of an Open Plaato Keg server (github.com/DarkJaeger/open-plaato-keg),
// the local replacement of the Plaato cloud shut down in November 2025. The
// kegs and airlocks connect to it over the Blynk TCP protocol; it serves their
// last values as JSON:
//   GET /api/alive           { status: "ok", version } (plain text on older servers)
//   GET /api/kegs            [{ id, amount_left, percent_of_beer_left, ... }]
//   GET /api/kegs/connected  [id, ...] the kegs connected right now (newer servers)
//   GET /api/airlocks        [{ id, label, temperature, bubbles_per_min, ... }]
//
// The API has no authentication. A server behind a reverse proxy with basic
// authentication is reached with `http://user:password@host`: fetch refuses
// credentials in a URL, so they travel in an Authorization header, and the
// errors never show the address.
// -----------------------------------------------------------------------------

const TIMEOUT_MS = 10_000;
const MAX_BODY = 2 * 1024 * 1024;

export class PlaatoError extends Error {
  /**
   * @param {string} message
   * @param {'network' | 'http' | 'format'} kind
   * @param {number} [status]
   */
  constructor(message, kind, status) {
    super(message);
    this.kind = kind;
    this.status = status;
  }
}

export class PlaatoClient {
  /**
   * @param {object} options
   * @param {URL} options.baseUrl
   * @param {typeof fetch} [options.fetch]
   * @param {number} [options.timeoutMs]
   */
  constructor({ baseUrl, fetch: fetchImpl, timeoutMs = TIMEOUT_MS }) {
    const url = new URL(baseUrl.href);
    this.headers = { accept: 'application/json', 'user-agent': 'gladys-plaato' };
    if (url.username || url.password) {
      // A lone "%" in a password is not an escape: keep it as typed.
      const decode = (value) => {
        try {
          return decodeURIComponent(value);
        } catch {
          return value;
        }
      };
      const user = decode(url.username);
      const password = decode(url.password);
      this.headers.authorization = `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
      url.username = '';
      url.password = '';
    }
    this.base = url.href.replace(/\/+$/, '');
    this.fetch = fetchImpl ?? globalThis.fetch;
    this.timeoutMs = timeoutMs;
  }

  /**
   * @param {string} path
   * @param {{ optional?: boolean, json?: boolean }} [options] optional: a 404 resolves null
   */
  async get(path, { optional = false, json = true } = {}) {
    let response;
    try {
      response = await this.fetch(`${this.base}${path}`, {
        headers: this.headers,
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      const reason =
        err?.name === 'TimeoutError' ? 'timeout' : (err?.cause?.code ?? err?.name ?? 'error');
      throw new PlaatoError(`Open Plaato Keg server unreachable (${reason})`, 'network');
    }
    if (optional && response.status === 404) {
      await response.body?.cancel().catch(() => {});
      return null;
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new PlaatoError(
        `Open Plaato Keg server answered HTTP ${response.status} on ${path}`,
        'http',
        response.status,
      );
    }
    const text = await response.text();
    if (text.length > MAX_BODY) {
      throw new PlaatoError(`Answer too large on ${path}`, 'format');
    }
    if (!json) {
      return text;
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new PlaatoError(`Not a JSON answer on ${path}`, 'format');
    }
  }

  /** The server version, e.g. "0.1.97": `{ status, version }`, plain text on older servers. */
  async alive() {
    const text = String(await this.get('/api/alive', { json: false })).trim();
    let version = text;
    try {
      const body = JSON.parse(text);
      if (body && typeof body === 'object') {
        version = typeof body.version === 'string' ? body.version : '';
      }
    } catch {
      // An older server: the version as plain text.
    }
    return version.trim().slice(0, 40);
  }

  async kegs() {
    const body = await this.get('/api/kegs');
    if (!Array.isArray(body)) {
      throw new PlaatoError('The keg list is not an array', 'format');
    }
    return body;
  }

  /** The ids of the connected kegs, or null when the server cannot tell. */
  async connectedKegs() {
    const body = await this.get('/api/kegs/connected', { optional: true });
    return Array.isArray(body) ? body.map(String) : null;
  }

  /** The airlocks; [] on a server without airlock support (404). */
  async airlocks() {
    const body = await this.get('/api/airlocks', { optional: true });
    if (body === null) {
      return [];
    }
    if (!Array.isArray(body)) {
      throw new PlaatoError('The airlock list is not an array', 'format');
    }
    return body;
  }
}
