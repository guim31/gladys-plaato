// -----------------------------------------------------------------------------
// Registers every SDK handler on a GladysIntegration (or the SDK's fake
// Gladys) and returns the hub, so index.js stays a few lines and the tests
// drive the very same wiring.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './config.js';
import { CONNECTION_TEXT, PlaatoHub, WIDGET_KEY } from './hub.js';
import { SCENE_ACTIONS } from './scenes.js';
import { WIDGETS } from './widgets.js';

const logger = createLogger({ name: 'plaato-app' });

export const INIT_FAILED = {
  en: 'Initialization failed, check the integration logs.',
  fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
  de: 'Initialisierung fehlgeschlagen, sieh dir die Protokolle der Integration an.',
  es: 'La inicialización ha fallado, consulte los registros de la integración.',
};

/**
 * A failed action: Gladys shows the thrown message in red, the returned one
 * in green. The message is the multi-language object.
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

// The report shown under the "Test the connection" button.
export const TEST_TEXT = {
  en: (version, kegs, airlocks) =>
    `Connected to Open Plaato Keg ${version}: ${kegs} keg(s), ${airlocks} airlock(s).`,
  fr: (version, kegs, airlocks) =>
    `Connecté à Open Plaato Keg ${version} : ${kegs} fût(s), ${airlocks} barboteur(s).`,
  de: (version, kegs, airlocks) =>
    `Mit Open Plaato Keg ${version} verbunden: ${kegs} Fass/Fässer, ${airlocks} Gärröhrchen.`,
  es: (version, kegs, airlocks) =>
    `Conectado a Open Plaato Keg ${version}: ${kegs} barril(es), ${airlocks} airlock(s).`,
};

/** The multi-language message of a successful "Test the connection". */
export function testMessage(result) {
  return Object.fromEntries(
    Object.entries(TEST_TEXT).map(([language, render]) => [
      language,
      render(result.version || '?', result.kegs, result.airlocks),
    ]),
  );
}

/**
 * @param {object} gladys GladysIntegration instance
 * @param {object} [options] test seams: fetch, timers, now
 */
export function registerHandlers(gladys, options = {}) {
  const hub = new PlaatoHub({
    gladys,
    fetch: options.fetch,
    timers: options.timers ?? true,
    now: options.now,
  });

  // Resolved once the hub has started; every handler waits for it, so a
  // request arriving during the first read is not lost.
  let resolveReady;
  const ready = new Promise((resolve) => {
    resolveReady = resolve;
  });
  let started = false;
  const whenReady =
    (fn) =>
    async (...args) => {
      await ready;
      return fn(...args);
    };

  gladys.on('connected', async () => {
    try {
      if (started) {
        // A reconnection (Gladys restarted): re-send what Gladys may have lost.
        await hub.resync();
        return;
      }
      started = true;
      await hub.start(normalizeConfig(await gladys.getConfig()));
    } catch (err) {
      logger.error('Initialization failed', err);
      await gladys.setConnectionStatus(false, INIT_FAILED).catch(() => {});
    } finally {
      resolveReady();
    }
  });

  gladys.onScanRequest(whenReady(() => hub.rediscover()));

  // The container reads by its own timer; this only serves a Gladys that
  // polls anyway (and stays the fallback if the timer stalls).
  gladys.onPoll(whenReady((device) => hub.pollFromCore(device)));

  gladys.onDeviceCreated(whenReady((device) => hub.onDeviceCreated(device)));
  gladys.onDeviceUpdated(whenReady((device) => hub.onDeviceCreated(device)));
  gladys.onDeviceDeleted(whenReady(() => gladys.requestWidgetRefresh(WIDGET_KEY)));

  gladys.onConfigUpdated(
    whenReady(async (newConfig) => {
      await hub.reconfigure(normalizeConfig(newConfig));
    }),
  );

  gladys.onAction(
    'test_connection',
    whenReady(async () => {
      const result = await hub.testConnection();
      if (!result.ok) {
        logger.info(`Connection test failed (${result.reason})`);
        throw new ActionFailure(CONNECTION_TEXT[result.reason] ?? CONNECTION_TEXT.network);
      }
      logger.info(`Connection test: ${result.kegs} keg(s), ${result.airlocks} airlock(s)`);
      return testMessage(result);
    }),
  );

  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(
      key,
      whenReady((fields) => handler(hub, { fields })),
    );
  }

  for (const [key, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(
      key,
      whenReady((request) => widget.get(hub, request)),
    );
  }

  return {
    hub,
    ready,
    stop: () => hub.stop(),
  };
}
