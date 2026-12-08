// -----------------------------------------------------------------------------
// Scene action (manifest `scene_actions`, Gladys 5.1+): `keg_report`.
//
// Reads a keg (30 seconds old at most) and hands its figures to the next
// steps of the scene: numbers to test with "Continue only if", and a
// ready-made sentence for a message ("Il reste 12,4 L d'IPA (62 %)."). A scene
// action does not receive the user's language: the sentence and the errors
// follow the `language` of the configuration. Every failure is thrown.
// -----------------------------------------------------------------------------

import { KEG } from './devices.js';

export const FRESH_MS = 30_000;

// French elision: « d’IPA », « de Stout ».
const de = (beer) => (/^[aeiouyhàâéèêîôû]/i.test(beer) ? `d’${beer}` : `de ${beer}`);

export const SCENE_TEXT = {
  en: {
    left: (amount, beer, percent) => `${amount} L of ${beer} left (${percent} %).`,
    leftPercent: (beer, percent) => `${percent} % of ${beer} left.`,
    beer: 'beer',
    unknown: 'This device is not a keg of the Open Plaato Keg server.',
    unreachable: 'The Open Plaato Keg server does not answer.',
    offline: 'The keg is not connected to the Open Plaato Keg server.',
    noReading: 'The keg has not sent what is left yet.',
  },
  fr: {
    left: (amount, beer, percent) => `Il reste ${amount} L ${de(beer)} (${percent} %).`,
    leftPercent: (beer, percent) => `Il reste ${percent} % ${de(beer)}.`,
    beer: 'bière',
    unknown: 'Cet appareil n’est pas un fût du serveur Open Plaato Keg.',
    unreachable: 'Le serveur Open Plaato Keg ne répond pas.',
    offline: 'Le fût n’est pas connecté au serveur Open Plaato Keg.',
    noReading: 'Le fût n’a pas encore envoyé ce qui reste.',
  },
  de: {
    left: (amount, beer, percent) => `Noch ${amount} L ${beer} übrig (${percent} %).`,
    leftPercent: (beer, percent) => `Noch ${percent} % ${beer} übrig.`,
    beer: 'Bier',
    unknown: 'Dieses Gerät ist kein Fass des Open-Plaato-Keg-Servers.',
    unreachable: 'Der Open-Plaato-Keg-Server antwortet nicht.',
    offline: 'Das Fass ist nicht mit dem Open-Plaato-Keg-Server verbunden.',
    noReading: 'Das Fass hat den Rest noch nicht gesendet.',
  },
  es: {
    left: (amount, beer, percent) => `Quedan ${amount} L de ${beer} (${percent} %).`,
    leftPercent: (beer, percent) => `Queda un ${percent} % de ${beer}.`,
    beer: 'cerveza',
    unknown: 'Este dispositivo no es un barril del servidor Open Plaato Keg.',
    unreachable: 'El servidor Open Plaato Keg no responde.',
    offline: 'El barril no está conectado al servidor Open Plaato Keg.',
    noReading: 'El barril aún no ha enviado lo que queda.',
  },
};

const LOCALES = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };

export const formatNumber = (value, language) =>
  new Intl.NumberFormat(LOCALES[language] ?? 'en-GB', { maximumFractionDigits: 1 }).format(value);

/** The sentence of a keg, in one language. */
export function kegSentence(keg, language) {
  const text = SCENE_TEXT[language] ?? SCENE_TEXT.en;
  const beer = keg.beerStyle ?? text.beer;
  const percent = formatNumber(keg.percentLeft ?? 0, language);
  return keg.beerLeft === null
    ? text.leftPercent(beer, percent)
    : text.left(formatNumber(keg.beerLeft, language), beer, percent);
}

/**
 * @param {import('./hub.js').PlaatoHub} hub
 * @param {{ fields: { device?: string } }} request
 */
export async function kegReport(hub, { fields }) {
  const language = hub.config?.language ?? 'fr';
  const text = SCENE_TEXT[language] ?? SCENE_TEXT.en;
  if (hub.readAt === null || hub.now() - hub.readAt >= FRESH_MS) {
    await hub.cycle({ force: true });
  }
  if (hub.status !== 'ok') {
    throw new Error(text.unreachable);
  }
  const found = hub.find(fields?.device);
  if (!found || found.kind !== KEG) {
    throw new Error(text.unknown);
  }
  const keg = found.item;
  if (!hub.isOnline(keg.id)) {
    throw new Error(text.offline);
  }
  if (keg.percentLeft === null) {
    throw new Error(text.noReading);
  }
  const outputs = {
    percent_left: keg.percentLeft,
    beer_left_l: keg.beerLeft,
    last_pour_l: keg.lastPour,
    temperature: keg.temperature,
  };
  return {
    ...Object.fromEntries(Object.entries(outputs).filter(([, value]) => value !== null)),
    ...(keg.beerStyle ? { beer: keg.beerStyle } : {}),
    summary: kegSentence(keg, language),
  };
}

export const SCENE_ACTIONS = {
  keg_report: (hub, request) => kegReport(hub, request),
};
