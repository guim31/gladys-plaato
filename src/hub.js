// -----------------------------------------------------------------------------
// The Open Plaato Keg server seen from Gladys: discovery of its kegs and
// airlocks, the container's own refresh timer, the scene triggers and the
// connection status of the Configuration screen.
//
// One cycle reads the whole server (three GET on the local network) and
// publishes the changed states of the devices added to Gladys. The container
// reads by its own timer (Gladys 5.2.x never polls a device created without
// `should_poll`, GladysAssistant/Gladys#3198); the core's onPoll is a
// fallback that skips a read made less than 90 % of an interval ago.
//
// The server keeps the last values of a keg that went offline: when it lists
// the connected kegs, an offline keg publishes nothing (no stale value made
// fresh by the heartbeat), and the widget shows it offline.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { AIRLOCK, KEG, LIQUID_LOW, LIQUID_NORMAL, buildDevice, deviceIds } from './devices.js';
import { IssueLog } from './issues.js';
import { beerText, parseAirlock, parseKeg } from './model.js';
import { PlaatoClient } from './server.js';
import { FERMENTATION_TRIGGER, FermentationWatcher, KEG_TRIGGER, KegWatcher } from './triggers.js';

const logger = createLogger({ name: 'plaato' });

export const WIDGET_KEY = 'plaato_overview';

// An unchanged value is published again every 6 hours: the Gladys front
// shows "no recent value" past 48 hours.
export const STATE_HEARTBEAT_MS = 6 * 3600_000;

export const CONNECTION_TEXT = {
  missing: {
    en: 'Enter the address of your Open Plaato Keg server.',
    fr: 'Saisissez l’adresse de votre serveur Open Plaato Keg.',
    de: 'Gib die Adresse deines Open-Plaato-Keg-Servers ein.',
    es: 'Introduzca la dirección de su servidor Open Plaato Keg.',
  },
  invalid: {
    en: 'The server address is not valid: e.g. http://192.168.1.20:8085',
    fr: 'L’adresse du serveur n’est pas valide : par exemple http://192.168.1.20:8085',
    de: 'Die Serveradresse ist ungültig: z. B. http://192.168.1.20:8085',
    es: 'La dirección del servidor no es válida: p. ej. http://192.168.1.20:8085',
  },
  network: {
    en: 'The Open Plaato Keg server does not answer: check the address and that it runs.',
    fr: 'Le serveur Open Plaato Keg ne répond pas : vérifiez l’adresse et qu’il tourne.',
    de: 'Der Open-Plaato-Keg-Server antwortet nicht: Prüfe die Adresse und ob er läuft.',
    es: 'El servidor Open Plaato Keg no responde: compruebe la dirección y que esté en marcha.',
  },
  http: {
    en: 'This address does not answer like an Open Plaato Keg server (HTTP error).',
    fr: 'Cette adresse ne répond pas comme un serveur Open Plaato Keg (erreur HTTP).',
    de: 'Diese Adresse antwortet nicht wie ein Open-Plaato-Keg-Server (HTTP-Fehler).',
    es: 'Esta dirección no responde como un servidor Open Plaato Keg (error HTTP).',
  },
  format: {
    en: 'This address is not an Open Plaato Keg server: unexpected answer.',
    fr: 'Cette adresse n’est pas un serveur Open Plaato Keg : réponse inattendue.',
    de: 'Diese Adresse ist kein Open-Plaato-Keg-Server: unerwartete Antwort.',
    es: 'Esta dirección no es un servidor Open Plaato Keg: respuesta inesperada.',
  },
};

export class PlaatoHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {typeof fetch} [options.fetch] test seam
   * @param {boolean} [options.timers] run the periodic timer (tests may turn it off)
   * @param {() => number} [options.now]
   */
  constructor({ gladys, fetch, timers = true, now = () => Date.now() }) {
    this.gladys = gladys;
    this.fetch = fetch;
    this.timers = timers;
    this.now = now;
    this.issues = new IssueLog(logger);
    this.config = null;
    this.client = null;
    /** @type {Map<string, object>} keg id → parsed keg */
    this.kegs = new Map();
    /** @type {Map<string, object>} airlock id → parsed airlock */
    this.airlocks = new Map();
    /** Ids of the connected kegs, or null when the server cannot tell. */
    this.connected = null;
    this.version = null;
    this.readAt = null;
    this.signature = null;
    this.status = null;
    this.timer = null;
    this.stopped = false;
    this.running = null;
    this.runningClient = null;
    this.kegWatchers = new Map();
    this.fermentationWatchers = new Map();
  }

  // --- Lifecycle ---------------------------------------------------------------

  async start(config) {
    this.stopTimer();
    this.stopped = false;
    this.config = config;
    this.issues.clear();
    this.kegs = new Map();
    this.airlocks = new Map();
    this.connected = null;
    this.readAt = null;
    this.signature = null;
    this.kegWatchers = new Map();
    this.fermentationWatchers = new Map();
    if (!config.serverUrl) {
      this.client = null;
      const reason = config.serverUrlSet ? 'invalid' : 'missing';
      logger.info(
        reason === 'missing' ? 'No server address configured yet' : 'Invalid server address',
      );
      await this.setStatus(false, reason);
      return;
    }
    this.client = new PlaatoClient({ baseUrl: config.serverUrl, fetch: this.fetch });
    await this.cycle({ force: true });
    this.schedule();
  }

  async reconfigure(config) {
    if ((this.config?.serverUrl?.href ?? null) !== (config.serverUrl?.href ?? null)) {
      logger.info('New server address: reconnecting');
      await this.start(config);
      return;
    }
    this.config = config;
    // Names (language), temperature unit, polling of the devices not created yet.
    this.signature = null;
    await this.cycle({ force: true });
    this.schedule();
  }

  /** Gladys came back (WebSocket reconnected): re-send what it may have lost. */
  async resync() {
    this.signature = null;
    this.gladys.forgetPublishedStates?.();
    await this.cycle({ force: true });
    this.schedule();
  }

  /** "Scan" in the Discover tab. */
  async rediscover() {
    if (!this.client) {
      await this.gladys.publishDiscoveredDevices([]);
      return;
    }
    this.signature = null;
    await this.cycle({ force: true });
  }

  stop() {
    this.stopped = true;
    this.stopTimer();
  }

  stopTimer() {
    clearTimeout(this.timer);
    this.timer = null;
  }

  schedule() {
    this.stopTimer();
    if (!this.timers || this.stopped || !this.client) {
      return;
    }
    this.timer = setTimeout(async () => {
      this.timer = null;
      try {
        await this.cycle();
      } catch (err) {
        logger.error(`Refresh cycle failed (${err.message})`);
      } finally {
        this.schedule();
      }
    }, this.config.refreshIntervalMs);
  }

  // --- Reading -------------------------------------------------------------------

  /**
   * Reads the server, unless read less than half an interval ago (`timer`) or
   * 90 % of an interval ago (`core`, the fallback). Concurrent callers share
   * one read. Never throws.
   * @returns {Promise<boolean>} whether the server answered (or was read recently)
   */
  async cycle({ force = false, source = 'timer' } = {}) {
    if (this.running) {
      if (this.runningClient === this.client) {
        return this.running;
      }
      // A read of the previous address: wait for it, then read the new one.
      await this.running.catch(() => {});
      return this.cycle({ force, source });
    }
    if (!this.client) {
      return false;
    }
    const interval = this.config.refreshIntervalMs;
    const early = source === 'core' ? interval * 0.1 : interval / 2;
    if (!force && this.readAt !== null && this.now() - this.readAt < interval - early) {
      logger.debug(`Server read ${this.now() - this.readAt} ms ago, skipped`);
      return this.status === 'ok';
    }
    this.runningClient = this.client;
    this.running = this.read().finally(() => {
      this.running = null;
      this.runningClient = null;
    });
    return this.running;
  }

  async read() {
    const client = this.client;
    let kegs;
    let connected;
    let airlocks;
    try {
      kegs = await client.kegs();
      connected = await client.connectedKegs();
      airlocks = await client.airlocks();
    } catch (err) {
      if (client !== this.client) {
        return false;
      }
      this.readAt = this.now();
      this.issues.fail('server', `${err.message}: new attempt at the next refresh`);
      await this.setStatus(false, err.kind ?? 'network');
      return false;
    }
    if (client !== this.client) {
      return false;
    }
    this.readAt = this.now();
    this.issues.recover('server', 'Open Plaato Keg server reachable again');
    await this.setStatus(true);

    this.kegs = toMap(kegs.map((raw) => parseKeg(raw, this.config)));
    this.airlocks = toMap(airlocks.map((raw) => parseAirlock(raw, this.config)));
    this.connected = connected ? new Set(connected) : null;
    logger.debug(`Server read: ${this.kegs.size} keg(s), ${this.airlocks.size} airlock(s)`);
    await this.publishDevices();
    await this.publishStates();
    await this.fireTriggers();
    return true;
  }

  /** Whether a keg sends its values to the server; true when the server cannot tell. */
  isOnline(id) {
    return this.connected === null || this.connected.has(id);
  }

  async publishDevices() {
    const devices = [
      ...[...this.kegs.values()].map((keg) => buildDevice(this.gladys, KEG, keg, this.config)),
      ...[...this.airlocks.values()].map((airlock) =>
        buildDevice(this.gladys, AIRLOCK, airlock, this.config),
      ),
    ];
    const signature = JSON.stringify(devices);
    if (signature === this.signature) {
      return;
    }
    const before = this.signature;
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.signature = signature;
      this.issues.recover('gladys-discovery', 'Gladys accepts the discovered devices again');
      if (before === null || this.countChanged(before, devices)) {
        logger.info(
          `Open Plaato Keg server: ${this.kegs.size} keg(s), ${this.airlocks.size} airlock(s)`,
        );
      }
    } catch (err) {
      this.issues.fail(
        'gladys-discovery',
        `Gladys refused the discovered devices (${err.message})`,
      );
    }
  }

  countChanged(before, devices) {
    try {
      return JSON.parse(before).length !== devices.length;
    } catch {
      return true;
    }
  }

  /** The external ids of the devices added to Gladys. */
  createdIds() {
    return new Set((this.gladys.devices ?? []).map((device) => device.external_id));
  }

  /** The keg or airlock behind an external id: { kind, item, ids } or null. */
  find(externalId) {
    for (const [kind, map] of [
      [KEG, this.kegs],
      [AIRLOCK, this.airlocks],
    ]) {
      for (const item of map.values()) {
        const ids = deviceIds(this.gladys, kind, item.id);
        if (ids.device === externalId) {
          return { kind, item, ids };
        }
      }
    }
    return null;
  }

  kegStates(keg, ids) {
    const states = [
      ['percent_left', keg.percentLeft],
      ['beer_left', keg.beerLeft],
      ['last_pour', keg.lastPour],
      ['temperature', keg.temperature],
      [
        'low',
        keg.percentLeft === null
          ? null
          : keg.percentLeft <= this.config.lowLevel
            ? LIQUID_LOW
            : LIQUID_NORMAL,
      ],
      ['leak', keg.leak],
    ]
      .filter(([, value]) => value !== null)
      .map(([key, state]) => ({ device_feature_external_id: ids.feature(key), state }));
    const beer = beerText(keg);
    if (beer) {
      states.push({ device_feature_external_id: ids.feature('beer'), text: beer });
    }
    return states;
  }

  airlockStates(airlock, ids) {
    return [
      ['bpm', airlock.bpm],
      ['bubbles', airlock.bubbles],
      ['temperature', airlock.temperature],
    ]
      .filter(([, value]) => value !== null)
      .map(([key, state]) => ({ device_feature_external_id: ids.feature(key), state }));
  }

  /** The states of the devices added to Gladys (or of one of them). */
  async publishStates(onlyExternalId = null) {
    const created = this.createdIds();
    const states = [];
    for (const keg of this.kegs.values()) {
      const ids = deviceIds(this.gladys, KEG, keg.id);
      if (!created.has(ids.device) || (onlyExternalId && onlyExternalId !== ids.device)) {
        continue;
      }
      if (!this.isOnline(keg.id)) {
        this.issues.fail(
          `keg:${keg.id}`,
          `Keg ${keg.label ?? keg.id.slice(-6)} is offline`,
          'info',
        );
        continue;
      }
      this.issues.recover(`keg:${keg.id}`, `Keg ${keg.label ?? keg.id.slice(-6)} is online again`);
      states.push(...this.kegStates(keg, ids));
    }
    for (const airlock of this.airlocks.values()) {
      const ids = deviceIds(this.gladys, AIRLOCK, airlock.id);
      if (created.has(ids.device) && (!onlyExternalId || onlyExternalId === ids.device)) {
        states.push(...this.airlockStates(airlock, ids));
      }
    }
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: STATE_HEARTBEAT_MS });
      this.issues.recover('gladys-states', 'Gladys accepts the states again');
    } catch (err) {
      this.issues.fail('gladys-states', `Gladys refused the states (${err.message})`);
    }
  }

  async fireTriggers() {
    const created = this.createdIds();
    for (const keg of this.kegs.values()) {
      const device = deviceIds(this.gladys, KEG, keg.id).device;
      if (!created.has(device) || !this.isOnline(keg.id)) {
        continue;
      }
      if (!this.kegWatchers.has(keg.id)) {
        this.kegWatchers.set(keg.id, new KegWatcher());
      }
      for (const level of this.kegWatchers.get(keg.id).update(keg.percentLeft)) {
        logger.info(`Keg ${keg.label ?? keg.id.slice(-6)} at ${keg.percentLeft} %`);
        await this.sceneEvent(KEG_TRIGGER, {
          device,
          threshold: String(level),
          percent_left: keg.percentLeft,
          beer_left_l: keg.beerLeft,
          beer: beerText(keg),
        });
      }
    }
    for (const airlock of this.airlocks.values()) {
      const device = deviceIds(this.gladys, AIRLOCK, airlock.id).device;
      if (!created.has(device)) {
        continue;
      }
      if (!this.fermentationWatchers.has(airlock.id)) {
        this.fermentationWatchers.set(airlock.id, new FermentationWatcher());
      }
      const watcher = this.fermentationWatchers.get(airlock.id);
      for (const level of watcher.update(airlock.bpm, this.now())) {
        logger.info(`Airlock ${airlock.label ?? airlock.id}: fermentation finished`);
        await this.sceneEvent(FERMENTATION_TRIGGER, {
          device,
          threshold: String(level),
          bubbles_per_minute: airlock.bpm,
          temperature: airlock.temperature,
        });
      }
    }
  }

  async sceneEvent(key, data) {
    try {
      await this.gladys.publishSceneEvent(key, data);
      this.issues.recover('gladys-events', 'Gladys accepts the scene events again');
    } catch (err) {
      this.issues.fail('gladys-events', `Gladys refused a scene event (${err.message})`);
    }
  }

  /** The core's onPoll (fallback): reads unless the timer just did. */
  async pollFromCore(device) {
    if (!this.find(device.external_id)) {
      logger.debug(`onPoll ignored for ${device.external_id}`);
      return;
    }
    await this.cycle({ source: 'core' });
  }

  /** A device was just added (or updated): send its states now, nudge the widget. */
  async onDeviceCreated(device) {
    if (this.find(device.external_id)) {
      await this.publishStates(device.external_id);
    }
    this.gladys.requestWidgetRefresh(WIDGET_KEY);
  }

  // --- Connection status -----------------------------------------------------------

  async setStatus(connected, reason) {
    const key = connected ? 'ok' : reason;
    if (this.status === key) {
      return;
    }
    this.status = key;
    try {
      if (connected) {
        await this.gladys.setConnectionStatus(true);
      } else {
        await this.gladys.setConnectionStatus(false, CONNECTION_TEXT[reason]);
      }
    } catch (err) {
      // Gladys unreachable: sent again on the next change of status.
      this.status = null;
      logger.debug(`Connection status not sent (${err.message})`);
    }
  }

  /** "Test the connection": reads the server now. */
  async testConnection() {
    if (!this.client) {
      return { ok: false, reason: this.config?.serverUrlSet ? 'invalid' : 'missing' };
    }
    try {
      this.version = await this.client.alive();
    } catch (err) {
      return { ok: false, reason: err.kind ?? 'network' };
    }
    const ok = await this.cycle({ force: true });
    if (!ok) {
      return { ok: false, reason: this.status ?? 'network' };
    }
    return { ok: true, version: this.version, kegs: this.kegs.size, airlocks: this.airlocks.size };
  }
}

function toMap(items) {
  const map = new Map();
  for (const item of items) {
    if (item && !map.has(item.id)) {
      map.set(item.id, item);
    }
  }
  return map;
}
