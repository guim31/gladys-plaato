// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// Refresh intervals, in seconds (a select: Gladys renders number fields
// without `step`). The server is on the local network: 30 seconds is cheap.
export const REFRESH_INTERVALS = ['30', '60', '120', '300'];

export const TEMPERATURE_UNITS = ['celsius', 'fahrenheit'];

// "Keg almost empty" level of the device feature, in percent.
export const LOW_LEVELS = ['5', '10', '15', '20', '25', '30'];

export const DEFAULT_CONFIG = {
  server_url: '',
  refresh_interval: '60',
  temperature_unit: 'celsius',
  airlock_temperature_unit: 'celsius',
  low_level: '15',
  language: 'fr',
};

/**
 * The address of the Open Plaato Keg server: `http(s)://host[:port]`, with or
 * without a trailing slash. A bare `host:port` gets `http://`. Returns null
 * when it cannot be an HTTP address.
 * @param {unknown} value
 * @returns {URL | null}
 */
export function parseServerUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    return null;
  }
  let text = value.trim();
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    text = `http://${text}`;
  }
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.hostname === '') {
    return null;
  }
  // The API paths are added to the base: keep a reverse-proxy prefix, drop
  // the query and the fragment.
  url.pathname = url.pathname.replace(/\/+$/, '');
  url.search = '';
  url.hash = '';
  return url;
}

const pick = (list, value, fallback) => (list.includes(String(value)) ? String(value) : fallback);

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const interval = pick(
    REFRESH_INTERVALS,
    source.refresh_interval,
    DEFAULT_CONFIG.refresh_interval,
  );
  return {
    serverUrl: parseServerUrl(source.server_url),
    // What the user typed, to tell "nothing yet" from "not an address".
    serverUrlSet: typeof source.server_url === 'string' && source.server_url.trim() !== '',
    refreshIntervalMs: Number(interval) * 1000,
    temperatureUnit: pick(TEMPERATURE_UNITS, source.temperature_unit, 'celsius'),
    airlockTemperatureUnit: pick(TEMPERATURE_UNITS, source.airlock_temperature_unit, 'celsius'),
    lowLevel: Number(pick(LOW_LEVELS, source.low_level, DEFAULT_CONFIG.low_level)),
    language: pick(LANGUAGES, source.language, DEFAULT_CONFIG.language),
  };
}
