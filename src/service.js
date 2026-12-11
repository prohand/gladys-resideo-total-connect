// -----------------------------------------------------------------------------
// The Total Connect service: the link between the account and Gladys.
//
// One refresh reads every location of the account (one request per location,
// whatever its number of zones), then:
//   - publishes the devices again when their structure changed (new zone...);
//   - publishes the states that changed (publishChangedStates);
//   - fires the scene events of the transitions (src/events.js);
//   - reports the connection status shown in the Configuration screen.
//
// The refreshes run on the integration's own timer, at the interval of the
// config: no Gladys polling, so one request serves the panel and all its zones.
//
// A refused login stops the refreshes until the credentials change: retrying
// a wrong password in a loop could lock the Total Connect account.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { AuthenticationError, TotalConnectClient } from './totalconnect/client.js';
import { TotalConnectAccount } from './totalconnect/account.js';
import { ALARM_STATES, ARM_MODES } from './totalconnect/model.js';
import { buildDevices, buildStates, devicesSignature, resolveExternalId } from './devices/index.js';
import { PANEL_FEATURES } from './devices/panel.js';
import { connectionLostEvent, diffEvents } from './events.js';
import { hasCredentials, normalizeConfig } from './config.js';

const logger = createLogger({ name: 'total-connect' });

// An unchanged state is still re-sent every 30 minutes, so it stays recently
// dated in Gladys.
const HEARTBEAT_MS = 30 * 60 * 1000;
// After a command, the panel needs a few seconds to report its new state.
export const COMMAND_REFRESH_DELAY_MS = 5_000;

export const MESSAGES = {
  NOT_CONFIGURED: {
    en: 'Enter your Total Connect username and password in the configuration.',
    fr: "Saisissez votre nom d'utilisateur et votre mot de passe Total Connect dans la configuration.",
    de: 'Geben Sie Ihren Total Connect-Benutzernamen und Ihr Passwort in der Konfiguration ein.',
    es: 'Introduzca su usuario y contraseña de Total Connect en la configuración.',
  },
  AUTH_FAILED: {
    en: 'Total Connect refused the username or password: check them, then save again.',
    fr: "Total Connect a refusé le nom d'utilisateur ou le mot de passe : vérifiez-les puis enregistrez à nouveau.",
    de: 'Total Connect hat Benutzername oder Passwort abgelehnt: prüfen und erneut speichern.',
    es: 'Total Connect rechazó el usuario o la contraseña: compruébelos y vuelva a guardar.',
  },
};

function unreachableMessage(err) {
  const reason = String(err?.message ?? err).slice(0, 120);
  return {
    en: `Total Connect is unreachable: ${reason}`,
    fr: `Total Connect est injoignable : ${reason}`,
    de: `Total Connect ist nicht erreichbar: ${reason}`,
    es: `Total Connect no está disponible: ${reason}`,
  };
}

export class TotalConnectService {
  /**
   * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
   * @param {object} [options]
   * @param {(options: object) => TotalConnectClient} [options.createClient] injected in the tests
   * @param {() => void} [options.onChange] called when the snapshot changed (widgets)
   */
  constructor(
    gladys,
    {
      createClient = (options) => new TotalConnectClient(options),
      onChange = () => {},
      timers = { setTimeout, clearTimeout },
    } = {},
  ) {
    this.gladys = gladys;
    this.createClient = createClient;
    this.onChange = onChange;
    this.timers = timers;
    this.config = normalizeConfig();
    this.account = null;
    // Last snapshot of the account (see src/totalconnect/account.js).
    this.locations = [];
    this.hasSnapshot = false;
    // null: not tried yet; then whether the last refresh succeeded.
    this.online = null;
    this.lastError = null;
    this.lastRefresh = null;
    this.authFailed = false;
    this.signature = null;
    this.running = false;
    this.timer = null;
    this.refreshing = null;
    this.fingerprint = null;
  }

  /** Apply a new configuration, and (re)start the refreshes. */
  async applyConfig(raw) {
    const config = normalizeConfig(raw);
    const credentialsChanged =
      config.username !== this.config.username || config.password !== this.config.password;
    this.config = config;
    if (credentialsChanged || !this.account) {
      this.account = hasCredentials(config)
        ? new TotalConnectAccount(
            this.createClient({ username: config.username, password: config.password }),
          )
        : null;
      this.authFailed = false;
      this.locations = [];
      this.hasSnapshot = false;
      this.online = null;
      this.lastError = null;
    }
    await this.start();
  }

  /** Start (or restart, after a reconnection) the refreshes. */
  async start() {
    this.running = true;
    // Gladys may have lost the discovered devices: publish them again.
    this.signature = null;
    await this.refresh();
  }

  /** Stop the refreshes (disconnection, shutdown). */
  stop() {
    this.running = false;
    this.#clearTimer();
  }

  #clearTimer() {
    if (this.timer) {
      this.timers.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  #schedule(delayMs = this.config.poll_frequency * 1000) {
    this.#clearTimer();
    if (!this.running || !this.account || this.authFailed) {
      return;
    }
    this.timer = this.timers.setTimeout(() => {
      this.timer = null;
      return this.refresh().catch((err) => logger.error('Refresh failed', err));
    }, delayMs);
    this.timer?.unref?.();
  }

  /**
   * Read the account now. Concurrent calls share the same refresh. Resolves
   * true when Total Connect answered.
   */
  async refresh({ publishDevices = false } = {}) {
    if (!this.refreshing) {
      this.refreshing = this.#refresh().finally(() => {
        this.refreshing = null;
        this.#schedule();
      });
    }
    const ok = await this.refreshing;
    if (publishDevices) {
      await this.#publishDevices(true);
    }
    return ok;
  }

  async #refresh() {
    if (!this.account) {
      this.online = false;
      await this.gladys.setConnectionStatus(false, MESSAGES.NOT_CONFIGURED);
      this.#notifyChange();
      return false;
    }
    if (this.authFailed) {
      return false;
    }
    let snapshot;
    try {
      snapshot = await this.account.snapshot();
    } catch (err) {
      await this.#fail(err);
      return false;
    }
    const previous = this.hasSnapshot ? this.locations : null;
    this.locations = snapshot;
    this.hasSnapshot = true;
    this.lastRefresh = new Date();

    await this.#publishDevices(false);
    await this.gladys.publishChangedStates(buildStates(this.gladys, snapshot), {
      heartbeat: HEARTBEAT_MS,
    });
    for (const event of diffEvents(this.gladys, previous, snapshot)) {
      await this.#publishSceneEvent(event);
    }
    if (this.online !== true) {
      this.online = true;
      this.lastError = null;
      await this.gladys.setConnectionStatus(true);
    }
    this.#notifyChange();
    return true;
  }

  async #fail(err) {
    const wasOnline = this.online === true;
    this.online = false;
    this.lastError = err;
    if (err instanceof AuthenticationError) {
      // Never retried in a loop: the account could get locked.
      this.authFailed = true;
      logger.error(`Total Connect login refused: ${err.message}`);
      await this.gladys.setConnectionStatus(false, MESSAGES.AUTH_FAILED);
    } else {
      logger.warn(`Total Connect refresh failed: ${err.message}`);
      await this.gladys.setConnectionStatus(false, unreachableMessage(err));
    }
    if (wasOnline) {
      await this.#publishSceneEvent(connectionLostEvent(err.message));
    }
    this.#notifyChange();
  }

  // Tell the widgets, only when what they show changed.
  #notifyChange() {
    const fingerprint = JSON.stringify([this.online, this.authFailed, this.locations]);
    if (fingerprint !== this.fingerprint) {
      this.fingerprint = fingerprint;
      this.onChange();
    }
  }

  async #publishSceneEvent({ key, data }) {
    try {
      await this.gladys.publishSceneEvent(key, data);
    } catch (err) {
      // A refused event (rate limit...) must not stop the states.
      logger.warn(`Scene event ${key} refused: ${err.message}`);
    }
  }

  async #publishDevices(force) {
    const signature = devicesSignature(this.locations);
    if (!force && signature === this.signature) {
      return;
    }
    await this.gladys.publishDiscoveredDevices(buildDevices(this.gladys, this.locations));
    this.signature = signature;
  }

  /** Ask for a refresh shortly, once the panel applied a command. */
  #refreshSoon() {
    this.#schedule(COMMAND_REFRESH_DELAY_MS);
  }

  #client() {
    if (!this.account) {
      throw new Error('Total Connect is not configured');
    }
    return this.account.client;
  }

  /** The location (and zone) a device or feature external id points at. */
  target(externalId) {
    const target = resolveExternalId(this.gladys, this.locations, externalId);
    if (!target) {
      throw new Error(`Unknown Total Connect device: ${externalId}`);
    }
    return target;
  }

  /**
   * Arm in a mode of ARM_MODES, or disarm (`disarmed`), the location of a
   * device. Resolves the state before the command.
   */
  async setMode(externalId, mode) {
    const { location } = this.target(externalId);
    const client = this.#client();
    const previousState = location.state;
    const options = { usercode: this.config.usercode, partitions: location.partitionIds };
    if (mode === ALARM_STATES.DISARMED) {
      // Already disarmed: nothing to send (the panel would refuse it).
      if (previousState !== ALARM_STATES.DISARMED && previousState !== ALARM_STATES.DISARMING) {
        await client.disarm(location, options);
      }
    } else if (Object.hasOwn(ARM_MODES, mode)) {
      await client.arm(location, { ...options, armType: ARM_MODES[mode] });
    } else {
      throw new Error(`Unknown arming mode: ${mode}`);
    }
    logger.info(`${location.name}: ${mode} requested`);
    this.#refreshSoon();
    return { location, previousState };
  }

  /** Bypass a zone until the next disarm. Resolves the zone. */
  async bypassZone(externalId) {
    const { location, zone } = this.target(externalId);
    if (!zone) {
      throw new Error('Choose a zone, not an alarm panel');
    }
    if (zone.canBeBypassed === false) {
      throw new Error(`The zone "${zone.name}" cannot be bypassed`);
    }
    await this.#client().bypassZones(location, {
      zoneIds: [zone.id],
      usercode: this.config.usercode,
    });
    logger.info(`${location.name}: zone ${zone.id} bypassed`);
    this.#refreshSoon();
    return zone;
  }

  /** Clear every bypass of a location. Resolves the number of zones cleared. */
  async clearBypass(externalId) {
    const { location } = this.target(externalId);
    const bypassed = location.zones.filter((zone) => zone.bypassed).length;
    if (bypassed === 0) {
      return 0;
    }
    await this.#client().clearBypass(location, {
      usercode: this.config.usercode,
      partitions: location.partitionIds,
    });
    logger.info(`${location.name}: bypasses cleared`);
    this.#refreshSoon();
    return bypassed;
  }

  /** onSetValue: the arming mode select of a panel. */
  async setValue(device, feature, value) {
    const target = this.target(feature.external_id);
    if (target.zone || target.featureKey !== PANEL_FEATURES.MODE) {
      throw new Error(`${feature.external_id} cannot be controlled`);
    }
    await this.setMode(device.external_id, String(value));
  }

  /**
   * The `test_connection` action: log in and read the account now, even
   * after a refused login (the user asks for it explicitly).
   */
  async testConnection() {
    if (!this.account) {
      throw new Error(MESSAGES.NOT_CONFIGURED.en);
    }
    this.authFailed = false;
    this.running = true;
    if (!(await this.refresh({ publishDevices: true }))) {
      throw this.lastError;
    }
    return this.locations;
  }
}
