// -----------------------------------------------------------------------------
// Integration configuration.
//
// The configuration is filled in by the user in Gladys, from the `config_schema`
// declared in `gladys-assistant-integration.json`. The SDK fetches it for you
// (`gladys.getConfig()`) and notifies you of every change through
// `gladys.onConfigUpdated()`.
//
// This module only provides defaults and normalizes the received object, so the
// rest of the code never has to deal with `undefined`.
// -----------------------------------------------------------------------------

// Bounds of the refresh interval, in seconds (the manifest declares the same).
export const POLL_FREQUENCY_MIN = 15;
export const POLL_FREQUENCY_MAX = 3600;

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest.
export const DEFAULT_CONFIG = {
  username: '',
  password: '',
  // Panel user code used to arm, disarm and bypass. Empty: the account needs
  // none (sent as -1, like the official app does).
  usercode: '',
  // Seconds between two reads of the panel status (Home Assistant: 30 s).
  poll_frequency: 30,
};

const text = (value) => (value === undefined || value === null ? '' : String(value));

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const frequency = Number(raw.poll_frequency ?? DEFAULT_CONFIG.poll_frequency);
  return {
    username: text(raw.username).trim(),
    // A password may start or end with a space: kept as typed.
    password: text(raw.password),
    usercode: text(raw.usercode).trim(),
    poll_frequency: Number.isFinite(frequency)
      ? Math.min(Math.max(frequency, POLL_FREQUENCY_MIN), POLL_FREQUENCY_MAX)
      : DEFAULT_CONFIG.poll_frequency,
  };
}

/** True when the credentials needed to log in are filled in. */
export function hasCredentials(config) {
  return Boolean(config.username && config.password);
}
