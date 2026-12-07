// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `plaato_overview`.
//
// The kegs and airlocks added to Gladys at a glance, one row each (card-list,
// 8 rows at most): the name given in Gladys, the beer, what is left and the
// temperature; a badge for an offline, leaking or almost empty keg, and for
// an airlock still bubbling. Kegs or airlocks can be hidden in the settings.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { AIRLOCK, KEG, deviceIds } from './devices.js';
import { WIDGET_KEY } from './hub.js';
import { formatNumber } from './scenes.js';

export const HIDE_OPTIONS = ['kegs', 'airlocks'];
const MAX_ROWS = 8;

export const TEXT = {
  empty: {
    en: 'Add your kegs and airlocks in the Discover tab of the Plaato integration.',
    fr: 'Ajoutez vos fûts et barboteurs dans l’onglet Découverte de l’intégration Plaato.',
    de: 'Füge deine Fässer und Gärröhrchen im Tab „Entdecken“ der Plaato-Integration hinzu.',
    es: 'Añada sus barriles y airlocks en la pestaña Descubrir de la integración Plaato.',
  },
  unreachable: {
    en: 'The Open Plaato Keg server does not answer.',
    fr: 'Le serveur Open Plaato Keg ne répond pas.',
    de: 'Der Open-Plaato-Keg-Server antwortet nicht.',
    es: 'El servidor Open Plaato Keg no responde.',
  },
  offline: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Sin conexión' },
  leak: { en: 'Leak', fr: 'Fuite', de: 'Leck', es: 'Fuga' },
  low: { en: 'Almost empty', fr: 'Presque vide', de: 'Fast leer', es: 'Casi vacío' },
  active: { en: 'Fermenting', fr: 'Fermente', de: 'Gärt', es: 'Fermentando' },
  calm: { en: 'Calm', fr: 'Calme', de: 'Ruhig', es: 'En calma' },
  bpm: { en: 'bpm', fr: 'bpm', de: 'bpm', es: 'bpm' },
};

const t = (text, language) => text[language] ?? text.en;

const hiddenSet = (value) =>
  new Set((Array.isArray(value) ? value : []).filter((item) => HIDE_OPTIONS.includes(item)));

const degrees = (hub) => (hub.config?.temperatureUnit === 'fahrenheit' ? '°F' : '°C');

function kegRow(hub, keg, name, lang) {
  const parts = [];
  if (keg.beerStyle) {
    parts.push(keg.beerStyle);
  }
  if (keg.beerLeft !== null) {
    parts.push(`${formatNumber(keg.beerLeft, lang)} L`);
  }
  if (keg.temperature !== null) {
    parts.push(`${formatNumber(keg.temperature, lang)} ${degrees(hub)}`);
  }
  let badge;
  if (!hub.isOnline(keg.id)) {
    badge = { text: t(TEXT.offline, lang), color: WIDGET_COLORS.NEUTRAL };
  } else if (keg.leak === 1) {
    badge = { text: t(TEXT.leak, lang), color: WIDGET_COLORS.DANGER };
  } else if (keg.percentLeft !== null) {
    badge = {
      text: `${formatNumber(keg.percentLeft, lang)} %`,
      color: keg.percentLeft <= hub.config.lowLevel ? WIDGET_COLORS.WARNING : WIDGET_COLORS.SUCCESS,
    };
  }
  return { title: name, subtitle: parts.join(' · ') || undefined, ...(badge ? { badge } : {}) };
}

function airlockRow(hub, airlock, name, lang) {
  const parts = [];
  if (airlock.bpm !== null) {
    parts.push(`${formatNumber(airlock.bpm, lang)} ${t(TEXT.bpm, lang)}`);
  }
  if (airlock.temperature !== null) {
    parts.push(`${formatNumber(airlock.temperature, lang)} ${degrees(hub)}`);
  }
  const badge =
    airlock.bpm === null
      ? undefined
      : airlock.bpm >= 1
        ? { text: t(TEXT.active, lang), color: WIDGET_COLORS.INFO }
        : { text: t(TEXT.calm, lang), color: WIDGET_COLORS.NEUTRAL };
  return { title: name, subtitle: parts.join(' · ') || undefined, ...(badge ? { badge } : {}) };
}

/**
 * @param {import('./hub.js').PlaatoHub} hub
 * @param {{ settings?: object, language?: string }} request
 */
export async function widgetContent(hub, { settings = {}, language = 'en' } = {}) {
  const lang = ['en', 'fr', 'de', 'es'].includes(language) ? language : 'en';
  const ttl = Math.round((hub.config?.refreshIntervalMs ?? 60_000) / 1000);
  if (hub.status !== 'ok') {
    return { ttl_seconds: 60, components: [{ type: 'text', text: t(TEXT.unreachable, lang) }] };
  }
  const hide = hiddenSet(settings?.hide);
  // The names given in Gladys, kept up to date by the SDK.
  const created = new Map((hub.gladys.devices ?? []).map((device) => [device.external_id, device]));
  const items = [];
  const sources = [
    [KEG, hub.kegs, kegRow, 'kegs'],
    [AIRLOCK, hub.airlocks, airlockRow, 'airlocks'],
  ];
  for (const [kind, map, row, option] of sources) {
    if (hide.has(option)) {
      continue;
    }
    for (const item of map.values()) {
      const device = created.get(deviceIds(hub.gladys, kind, item.id).device);
      if (device) {
        items.push(row(hub, item, String(device.name ?? '').slice(0, 60) || item.id, lang));
      }
    }
  }
  if (items.length === 0) {
    return { ttl_seconds: ttl, components: [{ type: 'text', text: t(TEXT.empty, lang) }] };
  }
  return {
    ttl_seconds: ttl,
    components: [{ type: 'card-list', display: 'list', items: items.slice(0, MAX_ROWS) }],
  };
}

export const WIDGETS = {
  [WIDGET_KEY]: {
    get: (hub, request) => widgetContent(hub, request),
  },
};
