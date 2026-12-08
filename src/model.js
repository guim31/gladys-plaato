// -----------------------------------------------------------------------------
// The kegs and airlocks of the Open Plaato Keg server, read defensively: every
// value comes as a string ("12.000"), a pin the device never sent is missing,
// and the units are those set on the keg (metric or US, weight or volume).
//
// Gladys knows the liter but neither the gallon, the kilogram nor the pound:
// every amount is converted to liters. In weight mode the keg weighs the beer,
// and one kilogram of beer is taken for one liter (a beer is 1.00 to 1.02 kg/L):
// `amountApprox` says so.
// -----------------------------------------------------------------------------

const US_GALLON_L = 3.785411784;
const US_FL_OZ_L = 0.0295735295625;
const POUND_KG = 0.45359237;

/** A finite number from a number or a numeric string, else null. */
export function num(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== 'string' || value.trim() === '') {
    return null;
  }
  const parsed = Number(value.trim().replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

const text = (value, max = 60) => {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed.slice(0, max);
};

export const round = (value, digits = 2) => (value === null ? null : Number(value.toFixed(digits)));

const clamp = (value, min, max) => (value === null ? null : Math.min(max, Math.max(min, value)));

/** °C ↔ °F. */
export function convertTemperature(value, from, to) {
  if (value === null || from === to) {
    return value;
  }
  return to === 'fahrenheit' ? (value * 9) / 5 + 32 : ((value - 32) * 5) / 9;
}

/** Liters per unit of the amount left, from `beer_left_unit` (or the unit system). */
function amountFactor(unit, usSystem) {
  const value = (text(unit) ?? '').toLowerCase();
  if (/^(l|litre|liter|litres|liters)$/.test(value)) {
    return { factor: 1, approx: false };
  }
  if (/^(gal|gallon|gallons)$/.test(value)) {
    return { factor: US_GALLON_L, approx: false };
  }
  if (/^(kg|kilogram|kilograms)$/.test(value)) {
    return { factor: 1, approx: true };
  }
  if (/^(lb|lbs|pound|pounds)$/.test(value)) {
    return { factor: POUND_KG, approx: true };
  }
  if (value === '') {
    return { factor: usSystem ? US_GALLON_L : 1, approx: false };
  }
  return null;
}

/**
 * Liters per unit of the last pour. The server keeps `last_pour` in the unit of
 * `beer_left_unit` (it bounds it per that unit, keg_data_processor.ex); the
 * suffix of `last_pour_string` ("0.18L") is only the fallback.
 */
function pourFactor(beerLeftUnit, label, usSystem) {
  if (text(beerLeftUnit)) {
    const amount = amountFactor(beerLeftUnit, usSystem);
    if (amount) {
      return amount.factor;
    }
  }
  const suffix = (text(label) ?? '').match(/([a-z]+)\s*$/i)?.[1]?.toLowerCase();
  const fromSuffix = { l: 1, ml: 0.001, oz: US_FL_OZ_L, gal: US_GALLON_L }[suffix];
  return fromSuffix ?? (usSystem ? US_GALLON_L : 1);
}

/** A valid device id of the server, or null. */
export function deviceId(value) {
  const id = typeof value === 'number' ? String(value) : text(value, 200);
  return id && id.length <= 128 ? id : null;
}

/**
 * @param {object} raw an element of GET /api/kegs
 * @param {{ temperatureUnit: string }} config the display unit
 */
export function parseKeg(raw, config) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const id = deviceId(raw.id);
  if (!id) {
    return null;
  }
  const usSystem = String(raw.unit ?? '').trim() === '2';
  const sourceUnit = /F/i.test(String(raw.temperature_unit ?? ''))
    ? 'fahrenheit'
    : /C/i.test(String(raw.temperature_unit ?? ''))
      ? 'celsius'
      : usSystem
        ? 'fahrenheit'
        : 'celsius';
  const amount = amountFactor(raw.beer_left_unit, usSystem);
  const left = num(raw.amount_left);
  const pour = num(raw.last_pour);
  const leak = String(raw.leak_detection ?? '').trim();
  const pouring = num(raw.is_pouring);
  const abv = num(raw.my_abv) ?? num(raw.calculated_abv);
  return {
    id,
    label: text(raw.my_label),
    percentLeft: round(clamp(num(raw.percent_of_beer_left), 0, 100), 1),
    beerLeft: amount && left !== null ? round(clamp(left * amount.factor, 0, 1000), 2) : null,
    amountApprox: amount?.approx ?? false,
    lastPour:
      pour !== null
        ? round(
            clamp(pour * pourFactor(raw.beer_left_unit, raw.last_pour_string, usSystem), 0, 100),
            2,
          )
        : null,
    temperature: round(
      convertTemperature(num(raw.keg_temperature), sourceUnit, config.temperatureUnit),
      1,
    ),
    leak: leak === '1' ? 1 : leak === '0' ? 0 : null,
    pouring: pouring === null ? null : pouring !== 0,
    beerStyle: text(raw.my_beer_style) ?? text(raw.beer_style),
    abv: abv !== null && abv > 0 && abv < 100 ? round(abv, 2) : null,
    firmware: text(raw.firmware_version, 30),
  };
}

/**
 * @param {object} raw an element of GET /api/airlocks
 * @param {{ temperatureUnit: string, airlockTemperatureUnit: string }} config
 */
export function parseAirlock(raw, config) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const id = deviceId(raw.id);
  if (!id) {
    return null;
  }
  const bubbles = num(raw.total_bubble_count);
  return {
    id,
    label: text(raw.label),
    temperature: round(
      convertTemperature(
        num(raw.temperature),
        config.airlockTemperatureUnit,
        config.temperatureUnit,
      ),
      1,
    ),
    bpm: round(clamp(num(raw.bubbles_per_min), 0, 10_000), 2),
    bubbles: bubbles === null ? null : Math.max(0, Math.round(bubbles)),
  };
}

/** The readable sentence of the beer: "IPA · 5.25 %". */
export function beerText(keg) {
  if (!keg.beerStyle) {
    return null;
  }
  return keg.abv === null ? keg.beerStyle : `${keg.beerStyle} · ${keg.abv} %`;
}
