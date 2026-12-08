// -----------------------------------------------------------------------------
// The Gladys devices: one per keg, one per airlock of the Open Plaato Keg
// server, in the vocabulary of the core.
//
// Keg: percentage left (level-sensor/liquid-level-percent), beer left and
// last pour in liters (volume-sensor/decimal), temperature, "almost empty"
// (level-sensor/liquid-state: 0 low, 1 normal), leak (leak-sensor/binary,
// 1 = leak) and the beer (text: style and ABV).
// Airlock: bubbles per minute (unknown/unknown: the core has no rate unit),
// bubbles counted (counter-sensor/integer) and temperature.
//
// External ids are built from the id of the server (the auth token set on
// the device, or the id of a generic airlock), never from a label.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import {
  DEVICE_FEATURE_CATEGORIES as CATEGORIES,
  DEVICE_FEATURE_TYPES as TYPES,
  DEVICE_FEATURE_UNITS as UNITS,
  DEVICE_POLL_FREQUENCIES,
} from '@gladysassistant/integration-sdk';

export const KEG = 'keg';
export const AIRLOCK = 'airlock';

// LIQUID_STATE of the core.
export const LIQUID_LOW = 0;
export const LIQUID_NORMAL = 1;

export const NAMES = {
  en: {
    percent_left: 'Beer left (%)',
    beer_left: 'Beer left',
    last_pour: 'Last pour',
    temperature: 'Temperature',
    low: 'Keg almost empty',
    leak: 'Leak',
    beer: 'Beer',
    bpm: 'Bubbles per minute',
    bubbles: 'Bubbles counted',
  },
  fr: {
    percent_left: 'Bière restante (%)',
    beer_left: 'Bière restante',
    last_pour: 'Dernier service',
    temperature: 'Température',
    low: 'Fût presque vide',
    leak: 'Fuite',
    beer: 'Bière',
    bpm: 'Bulles par minute',
    bubbles: 'Bulles comptées',
  },
  de: {
    percent_left: 'Restbier (%)',
    beer_left: 'Restbier',
    last_pour: 'Letzter Zapfvorgang',
    temperature: 'Temperatur',
    low: 'Fass fast leer',
    leak: 'Leck',
    beer: 'Bier',
    bpm: 'Blasen pro Minute',
    bubbles: 'Gezählte Blasen',
  },
  es: {
    percent_left: 'Cerveza restante (%)',
    beer_left: 'Cerveza restante',
    last_pour: 'Último servicio',
    temperature: 'Temperatura',
    low: 'Barril casi vacío',
    leak: 'Fuga',
    beer: 'Cerveza',
    bpm: 'Burbujas por minuto',
    bubbles: 'Burbujas contadas',
  },
};

const TEMPERATURE_RANGE = { celsius: [-20, 60], fahrenheit: [-4, 140] };

const temperature = (config) => ({
  key: 'temperature',
  category: CATEGORIES.TEMPERATURE_SENSOR,
  type: TYPES.SENSOR.DECIMAL,
  unit: config.temperatureUnit === 'fahrenheit' ? UNITS.FAHRENHEIT : UNITS.CELSIUS,
  min: TEMPERATURE_RANGE[config.temperatureUnit][0],
  max: TEMPERATURE_RANGE[config.temperatureUnit][1],
});

export function kegSpecs(config) {
  return [
    {
      key: 'percent_left',
      category: CATEGORIES.LEVEL_SENSOR,
      type: TYPES.LEVEL_SENSOR.LIQUID_LEVEL_PERCENT,
      unit: UNITS.PERCENT,
      min: 0,
      max: 100,
    },
    {
      key: 'beer_left',
      category: CATEGORIES.VOLUME_SENSOR,
      type: TYPES.SENSOR.DECIMAL,
      unit: UNITS.LITER,
      min: 0,
      max: 60,
    },
    {
      key: 'last_pour',
      category: CATEGORIES.VOLUME_SENSOR,
      type: TYPES.SENSOR.DECIMAL,
      unit: UNITS.LITER,
      min: 0,
      max: 5,
    },
    temperature(config),
    {
      key: 'low',
      category: CATEGORIES.LEVEL_SENSOR,
      type: TYPES.LEVEL_SENSOR.LIQUID_STATE,
      min: 0,
      max: 2,
    },
    { key: 'leak', category: CATEGORIES.LEAK_SENSOR, type: TYPES.SENSOR.BINARY, min: 0, max: 1 },
    { key: 'beer', category: CATEGORIES.TEXT, type: TYPES.TEXT.TEXT, min: 0, max: 0 },
  ];
}

export function airlockSpecs(config) {
  return [
    {
      key: 'bpm',
      category: CATEGORIES.UNKNOWN,
      type: TYPES.SENSOR.UNKNOWN,
      min: 0,
      max: 1000,
    },
    {
      key: 'bubbles',
      category: CATEGORIES.COUNTER_SENSOR,
      type: TYPES.SENSOR.INTEGER,
      min: 0,
      max: 100_000_000,
    },
    temperature(config),
  ];
}

/**
 * The part of the external id that names the device: the id of the server
 * when it is made of safe characters (a keg's 32-character hex token), a hash
 * otherwise (a generic airlock may be called anything).
 */
export function platformId(id) {
  return /^[A-Za-z0-9_.-]{1,64}$/.test(id)
    ? id
    : `h${createHash('sha256').update(id).digest('hex').slice(0, 24)}`;
}

export const deviceIds = (gladys, kind, id) => gladys.externalIds(kind, platformId(id));

/** The polling fields: the core polls a listed period only, the container does the rest. */
export function pollingFields(config) {
  return Object.values(DEVICE_POLL_FREQUENCIES).includes(config.refreshIntervalMs)
    ? { should_poll: true, poll_frequency: config.refreshIntervalMs }
    : { should_poll: false };
}

// A 32-character auth token is told apart by its end; any other id is a name.
const shortId = (id) => (/^[0-9a-f]{32}$/i.test(id) ? id.slice(-6) : id.slice(0, 40));

export function defaultName(kind, item) {
  const product = kind === KEG ? 'Plaato Keg' : 'Plaato Airlock';
  return `${product} ${item.label ?? shortId(item.id)}`.slice(0, 80);
}

/**
 * The discovery payload of a keg or an airlock.
 * @param {object} gladys
 * @param {'keg' | 'airlock'} kind
 * @param {{ id: string, label: string | null, firmware?: string | null }} item
 * @param {object} config normalized configuration
 */
export function buildDevice(gladys, kind, item, config) {
  const ids = deviceIds(gladys, kind, item.id);
  const names = NAMES[config.language] ?? NAMES.en;
  const specs = kind === KEG ? kegSpecs(config) : airlockSpecs(config);
  return {
    name: defaultName(kind, item),
    external_id: ids.device,
    ...pollingFields(config),
    params: [
      { name: 'plaato_type', value: kind },
      ...(item.firmware ? [{ name: 'firmware', value: item.firmware }] : []),
    ],
    features: specs.map((spec) => ({
      name: names[spec.key],
      external_id: ids.feature(spec.key),
      category: spec.category,
      type: spec.type,
      ...(spec.unit ? { unit: spec.unit } : {}),
      min: spec.min,
      max: spec.max,
      read_only: true,
      has_feedback: false,
      keep_history: spec.key !== 'beer',
    })),
  };
}
