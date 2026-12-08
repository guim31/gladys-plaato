import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, parseServerUrl } from '../src/config.js';
import { beerText, convertTemperature, parseAirlock, parseKeg } from '../src/model.js';
import { platformId } from '../src/devices.js';
import { AIRLOCKS, KEGS } from './helpers/fakeServer.js';

const celsius = normalizeConfig({});
const fahrenheit = normalizeConfig({ temperature_unit: 'fahrenheit' });

test('a metric keg in volume mode', () => {
  const keg = parseKeg(KEGS[0], celsius);
  assert.deepEqual(keg, {
    id: '00000000000000000000000000000001',
    label: 'Basement Tap',
    percentLeft: 12,
    beerLeft: 3.8,
    amountApprox: false,
    lastPour: 0,
    temperature: 22.9,
    leak: 0,
    pouring: true,
    beerStyle: 'IPA',
    abv: 5.25,
    firmware: '2.0.10a',
  });
  assert.equal(beerText(keg), 'IPA · 5.25 %');
});

test('a keg in weight mode: the kilograms of beer are taken for liters', () => {
  const keg = parseKeg(KEGS[1], celsius);
  assert.equal(keg.beerLeft, 7.42);
  assert.equal(keg.amountApprox, true);
  assert.equal(keg.lastPour, 0.18);
  assert.equal(keg.percentLeft, 37);
  assert.equal(keg.beerStyle, null);
  assert.equal(beerText(keg), null);
  // Pounds are converted to kilograms first, the last pour too.
  assert.equal(
    parseKeg(
      { id: 'a', unit: '2', beer_left_unit: 'lbs', last_pour: '0.6', last_pour_string: '0.6lbs' },
      celsius,
    ).lastPour,
    0.27,
  );
  assert.equal(
    parseKeg({ ...KEGS[1], beer_left_unit: 'lbs', amount_left: '10' }, celsius).beerLeft,
    4.54,
  );
});

test('a keg in US units: gallons, ounces and °F converted', () => {
  const keg = parseKeg(KEGS[2], celsius);
  assert.equal(keg.beerLeft, 12.3);
  assert.equal(keg.lastPour, 0.36, 'the last pour is in the unit of the beer left');
  assert.equal(keg.temperature, 3.5);
  assert.equal(keg.leak, 1);
  assert.equal(parseKeg(KEGS[2], fahrenheit).temperature, 38.3);
  assert.equal(parseKeg(KEGS[0], fahrenheit).temperature, 73.2);
});

test('missing or hostile values publish nothing rather than a wrong value', () => {
  assert.equal(parseKeg(null, celsius), null);
  assert.equal(parseKeg({ amount_left: '3' }, celsius), null);
  const keg = parseKeg(
    {
      id: 'abc',
      amount_left: '-0.1',
      percent_of_beer_left: '130',
      beer_left_unit: 'pint',
      keg_temperature: 'NaN',
      leak_detection: '',
      my_abv: '0',
    },
    celsius,
  );
  assert.equal(keg.beerLeft, null, 'unknown unit');
  assert.equal(keg.percentLeft, 100);
  assert.equal(keg.temperature, null);
  assert.equal(keg.leak, null);
  assert.equal(keg.abv, null);
  assert.equal(parseKeg({ id: 'abc', amount_left: '-0.1' }, celsius).beerLeft, 0);
});

test('airlocks: bubbles per minute, bubbles counted, temperature in the configured units', () => {
  assert.deepEqual(parseAirlock(AIRLOCKS[0], celsius), {
    id: '00000000000000000000000000000002',
    label: 'Primary',
    temperature: 20.5,
    bpm: 23.4,
    bubbles: 48211,
  });
  const generic = parseAirlock(AIRLOCKS[1], celsius);
  assert.equal(generic.bubbles, null);
  assert.equal(generic.label, null);
  const sentInF = normalizeConfig({ airlock_temperature_unit: 'fahrenheit' });
  assert.equal(parseAirlock({ id: 'a', temperature: '68' }, sentInF).temperature, 20);
  assert.equal(convertTemperature(100, 'celsius', 'fahrenheit'), 212);
});

test('external ids: the keg token as is, a hash for any other id', () => {
  assert.equal(platformId(KEGS[0].id), KEGS[0].id);
  assert.match(platformId('my airlock/2'), /^h[0-9a-f]{24}$/);
  assert.equal(platformId('my airlock/2'), platformId('my airlock/2'));
});

test('the server address: scheme added, path kept, query dropped, invalid refused', () => {
  assert.equal(parseServerUrl('192.0.2.10:8085').href, 'http://192.0.2.10:8085/');
  assert.equal(
    parseServerUrl(' https://beer.example/plaato/ ').href,
    'https://beer.example/plaato',
  );
  assert.equal(parseServerUrl('http://192.0.2.10:8085/?x=1#y').href, 'http://192.0.2.10:8085/');
  assert.equal(parseServerUrl('ftp://192.0.2.10'), null);
  assert.equal(parseServerUrl('http://'), null);
  assert.equal(parseServerUrl(''), null);
  const config = normalizeConfig({ server_url: 'not a url at all' });
  assert.equal(config.serverUrl, null);
  assert.equal(config.serverUrlSet, true);
  assert.equal(normalizeConfig({ refresh_interval: '7' }).refreshIntervalMs, 60_000);
  assert.equal(normalizeConfig({ low_level: '20' }).lowLevel, 20);
});
