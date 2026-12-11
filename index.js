// -----------------------------------------------------------------------------
// Entry point of the Resideo Total Connect integration.
//
// Role of this file: wire the SDK to the Total Connect service (src/service.js).
// It holds no protocol logic. It only:
//   1. instantiates the SDK (connection, auth, reconnection: handled for you);
//   2. registers the event handlers BEFORE connect();
//   3. connects, then starts the service with the user's configuration.
//
// Environment variables provided by the Gladys supervisor to the container:
//   - GLADYS_HOST_API_URL         (host API URL)
//   - GLADYS_INTEGRATION_TOKEN    (integration-scoped JWT)
//   - GLADYS_INTEGRATION_SELECTOR (integration identifier)
// The SDK reads them automatically: `new GladysIntegration()` is enough.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { TotalConnectService } from './src/service.js';
import { createSceneActions } from './src/scenes.js';
import { createWidgets, refreshWidgets } from './src/widgets.js';
import { testConnectionMessage } from './src/actions.js';

const gladys = new GladysIntegration();

// Everything Total Connect: refresh loop, devices, states, scene events. It
// nudges the dashboard widgets when what they show changed.
const service = new TotalConnectService(gladys, { onChange: () => refreshWidgets(gladys) });

// --- Discovery: Gladys asks for the list of devices --------------------------
gladys.onScanRequest(async () => {
  logger.info('onScanRequest -> reading Total Connect and publishing the devices');
  await service.refresh({ publishDevices: true });
});

// --- Command: the user picks an arming mode on a panel -----------------------
gladys.onSetValue(async (device, feature, value) => {
  logger.info(`onSetValue <- ${feature.external_id} = ${value}`);
  // Throwing acks the command as failed: the user sees the reason.
  await service.setValue(device, feature, value);
});

// --- Manifest action: the "Test the connection" button -----------------------
gladys.onAction('test_connection', async () =>
  testConnectionMessage(await service.testConnection()),
);

// --- Scene actions -------------------------------------------------------------
for (const [key, handler] of Object.entries(createSceneActions(service))) {
  gladys.onSceneAction(key, handler);
}

// --- Dashboard widgets -------------------------------------------------------
for (const [key, widget] of Object.entries(createWidgets(service))) {
  gladys.onWidgetGet(key, widget.get);
  gladys.onWidgetAction(key, widget.action);
}

// --- Configuration updated by the user ---------------------------------------
gladys.onConfigUpdated(async (config) => {
  logger.info('onConfigUpdated -> new configuration received');
  await service.applyConfig(config);
});

// --- Connection lifecycle ----------------------------------------------------
// The SDK logs the WebSocket lifecycle itself; these handlers only (re)start
// and pause the Total Connect refreshes.
gladys.on('connected', async () => {
  try {
    await service.applyConfig(await gladys.getConfig());
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
    await gladys
      .setConnectionStatus(false, {
        en: 'Initialization failed, check the integration logs.',
        fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
        de: 'Die Initialisierung ist fehlgeschlagen, prüfen Sie die Logs der Integration.',
        es: 'La inicialización falló, consulte los registros de la integración.',
      })
      .catch(() => {});
  }
});

gladys.on('disconnected', () => {
  service.stop();
});

// --- Graceful shutdown -------------------------------------------------------
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
  service.stop();
});

// --- Startup -----------------------------------------------------------------
logger.info('Starting the Resideo Total Connect integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
