// -----------------------------------------------------------------------------
// Resideo Total Connect 2.0 cloud client.
//
// Total Connect has no local API: the panel talks to the Resideo cloud
// (AlarmNet), and every client — the official app, the web site, Home
// Assistant — goes through it. This client speaks the REST API the official web
// app uses, as documented by the `total-connect-client` Python library that
// powers the Home Assistant integration:
//
//   1. GET  totalconnect2.com/application.config.json -> OAuth client id, app
//      id/version and the RSA public key of the API;
//   2. POST rs.alarmnet.com/TC2API.Auth/token (OAuth2 "password" grant), the
//      username and password each encrypted with that key (RSA PKCS#1 v1.5);
//   3. Bearer requests to rs.alarmnet.com/TC2API.TCResource/api/...
//
// Every answer carries a `ResultCode`: 0 or 4500 is a success, a negative code
// an error (bad credentials, wrong user code, panel unreachable...).
//
// The credentials and tokens only live in memory, and are never logged.
// -----------------------------------------------------------------------------

import { constants, publicEncrypt } from 'node:crypto';

export const AUTH_CONFIG_URL = 'https://totalconnect2.com/application.config.json';
export const AUTH_TOKEN_URL = 'https://rs.alarmnet.com/TC2API.Auth/token';
export const API_BASE_URL = 'https://rs.alarmnet.com/TC2API.TCResource/';

// Result codes of the Total Connect API (see total-connect-client const.py).
export const RESULT_CODES = {
  SUCCESS: 0,
  COMMAND_ACCEPTED: 4500, // arm / disarm / session initiated
  CONNECTION_ERROR: 4101,
  BAD_USER_OR_PASSWORD: -50004,
  INVALID_SESSION_ID: -30002,
  FAILED_TO_BYPASS_ZONE: -4504,
  COMMAND_FAILED: -4502,
  USER_CODE_UNAVAILABLE: -4114,
  CANNOT_CONNECT: -4108,
  USER_CODE_INVALID: -4106,
  FAILED_TO_CONNECT: -4104,
  BAD_OBJECT_REFERENCE: -400,
  ACCOUNT_LOCKED: -123,
  FEATURE_NOT_SUPPORTED: -120,
  INVALID_SESSION: -102,
  AUTHENTICATION_FAILED: -100,
};

const SUCCESS_CODES = [RESULT_CODES.SUCCESS, RESULT_CODES.COMMAND_ACCEPTED];
const AUTH_CODES = [
  RESULT_CODES.BAD_USER_OR_PASSWORD,
  RESULT_CODES.AUTHENTICATION_FAILED,
  RESULT_CODES.ACCOUNT_LOCKED,
];
const SESSION_CODES = [RESULT_CODES.INVALID_SESSION, RESULT_CODES.INVALID_SESSION_ID];
// Transient: the cloud could not reach the panel this time.
const RETRYABLE_CODES = [
  RESULT_CODES.CONNECTION_ERROR,
  RESULT_CODES.FAILED_TO_CONNECT,
  RESULT_CODES.CANNOT_CONNECT,
  RESULT_CODES.BAD_OBJECT_REFERENCE,
];
const RETRYABLE_HTTP_STATUSES = [429, 500, 502, 503, 504];

// Default user code: accounts that do not need one to arm or disarm take -1.
export const DEFAULT_USERCODE = '-1';

/** Any failure of the Total Connect service. */
export class TotalConnectError extends Error {
  constructor(message, { resultCode, status } = {}) {
    super(message);
    this.name = 'TotalConnectError';
    this.resultCode = resultCode;
    this.status = status;
  }
}

/** The username or password is refused (or the account is locked). */
export class AuthenticationError extends TotalConnectError {
  constructor(message, details) {
    super(message, details);
    this.name = 'AuthenticationError';
  }
}

/** The panel user code is refused. */
export class UsercodeError extends TotalConnectError {
  constructor(message, details) {
    super(message, details);
    this.name = 'UsercodeError';
  }
}

/**
 * Result code of an answer: `ResultCode`, or `error` on the token endpoint.
 * A missing one means success, like the Python library reads it.
 */
export function resultCodeOf(body) {
  const value = body?.ResultCode || body?.error;
  if (value === undefined || value === null || value === '' || value === 0) {
    return RESULT_CODES.SUCCESS;
  }
  const code = Number.parseInt(value, 10);
  return Number.isNaN(code) ? undefined : code;
}

/** Throw the error matching a failed result code; return quietly on success. */
export function checkResultCode(body) {
  const code = resultCodeOf(body);
  if (SUCCESS_CODES.includes(code)) {
    return;
  }
  const details = { resultCode: code };
  const data =
    typeof body?.ResultData === 'string' && body.ResultData ? ` (${body.ResultData})` : '';
  if (AUTH_CODES.includes(code)) {
    const reason =
      code === RESULT_CODES.ACCOUNT_LOCKED ? 'account locked' : 'bad username or password';
    throw new AuthenticationError(`Total Connect refused the login: ${reason}`, details);
  }
  if (code === RESULT_CODES.USER_CODE_INVALID || code === RESULT_CODES.USER_CODE_UNAVAILABLE) {
    throw new UsercodeError('The panel refused the user code', details);
  }
  if (code === RESULT_CODES.COMMAND_FAILED) {
    throw new TotalConnectError(
      `The panel refused the command: is a zone open, or is the system already in that state?${data}`,
      details,
    );
  }
  if (code === RESULT_CODES.FAILED_TO_BYPASS_ZONE) {
    throw new TotalConnectError(`The panel could not bypass the zone${data}`, details);
  }
  if (code === RESULT_CODES.FEATURE_NOT_SUPPORTED) {
    throw new TotalConnectError(`Not supported by this panel or account${data}`, details);
  }
  if (RETRYABLE_CODES.includes(code)) {
    throw new TotalConnectError(`Total Connect could not reach the panel${data}`, details);
  }
  throw new TotalConnectError(`Total Connect error ${code ?? 'unknown'}${data}`, details);
}

/**
 * Form-encode a body the way the API expects it: a list is sent as repeated
 * keys (`partitions=1&partitions=2`), like Python `requests` does.
 */
export function encodeForm(data) {
  const form = new URLSearchParams();
  for (const [key, value] of Object.entries(data)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      form.append(key, String(item));
    }
  }
  return form;
}

/** RSA PKCS#1 v1.5 encryption of a credential, base64-encoded. */
export function encryptCredential(publicKeyPem, credential) {
  return publicEncrypt(
    { key: publicKeyPem, padding: constants.RSA_PKCS1_PADDING },
    Buffer.from(credential, 'utf8'),
  ).toString('base64');
}

/** Read the parts of application.config.json the login needs. */
export function parseAppConfig(config) {
  try {
    const app = config.AppConfig[0];
    const brand = config.brandInfo.find((info) => info.BrandName === 'totalconnect');
    if (!app.tc2APIKey || !app.tc2ClientId || !brand?.AppID) {
      throw new Error('missing keys');
    }
    return {
      clientId: app.tc2ClientId,
      appId: brand.AppID,
      appVersion: `${config.RevisionNumber}.${String(config.version).split('.').at(-1)}`,
      publicKeyPem: `-----BEGIN PUBLIC KEY-----\n${app.tc2APIKey}\n-----END PUBLIC KEY-----`,
    };
  } catch {
    throw new TotalConnectError('Unexpected Total Connect application configuration');
  }
}

const toBoolean = (value) => value === true;

function parseLocation(info) {
  return {
    id: info.LocationID,
    name: info.LocationName || `Location ${info.LocationID}`,
    securityDeviceId: info.SecurityDeviceID,
  };
}

function parseZone(zone) {
  return {
    id: zone.ZoneID,
    name: zone.ZoneDescription || `Zone ${zone.ZoneID}`,
    status: Number(zone.ZoneStatus) || 0,
    typeId: zone.ZoneTypeId ?? null,
    canBeBypassed: zone.CanBeBypassed === undefined ? null : zone.CanBeBypassed === true,
    partitionId: zone.PartitionId ?? zone.PartitionID ?? null,
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export class TotalConnectClient {
  /**
   * @param {object} options
   * @param {string} options.username Total Connect username
   * @param {string} options.password Total Connect password
   * @param {typeof fetch} [options.fetch] injected in the tests
   * @param {(ms: number) => Promise<void>} [options.sleep] injected in the tests
   */
  constructor({
    username,
    password,
    fetch = globalThis.fetch,
    wait = sleep,
    now = Date.now,
    timeoutMs = 30_000,
    retryDelayMs = 3_000,
    maxAttempts = 3,
  }) {
    this.username = username;
    // Kept off enumerable properties so that a logged client never shows it.
    Object.defineProperty(this, 'password', { value: password, enumerable: false });
    this.fetch = fetch;
    this.wait = wait;
    this.now = now;
    this.timeoutMs = timeoutMs;
    this.retryDelayMs = retryDelayMs;
    this.maxAttempts = maxAttempts;
    this.app = null;
    Object.defineProperty(this, 'token', { value: null, writable: true, enumerable: false });
  }

  get loggedIn() {
    return this.token !== null;
  }

  async #fetch(url, init = {}) {
    try {
      return await this.fetch(url, { ...init, signal: AbortSignal.timeout(this.timeoutMs) });
    } catch (err) {
      throw new TotalConnectError(`Total Connect is unreachable: ${err.message}`);
    }
  }

  async #json(response) {
    try {
      return await response.json();
    } catch {
      throw new TotalConnectError(`Unexpected Total Connect answer (HTTP ${response.status})`, {
        status: response.status,
      });
    }
  }

  /** Log in: fetch the application configuration, then an OAuth token. */
  async login() {
    if (!this.username || !this.password) {
      throw new AuthenticationError('Missing Total Connect username or password');
    }
    const response = await this.#fetch(AUTH_CONFIG_URL, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new TotalConnectError(
        `Total Connect configuration unavailable (HTTP ${response.status})`,
        { status: response.status },
      );
    }
    this.app = parseAppConfig(await this.#json(response));
    await this.#requestToken({
      grant_type: 'password',
      username: encryptCredential(this.app.publicKeyPem, this.username),
      password: encryptCredential(this.app.publicKeyPem, this.password),
      client_id: this.app.clientId,
    });
  }

  async #requestToken(form) {
    const response = await this.#fetch(AUTH_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: encodeForm(form),
    });
    const body = await this.#json(response);
    if (!response.ok || !body.access_token) {
      this.token = null;
      const code = resultCodeOf(body);
      if (AUTH_CODES.includes(code) || [400, 401, 403].includes(response.status)) {
        checkResultCode(AUTH_CODES.includes(code) ? body : { ResultCode: -100 });
      }
      checkResultCode(body);
      throw new TotalConnectError(`Total Connect login failed (HTTP ${response.status})`, {
        status: response.status,
      });
    }
    this.token = {
      access: body.access_token,
      refresh: body.refresh_token ?? null,
      // Renewed a minute before it expires.
      expiresAt: this.now() + (Number(body.expires_in) || 3600) * 1000 - 60_000,
    };
  }

  async #ensureToken() {
    if (this.token && this.now() < this.token.expiresAt) {
      return;
    }
    if (this.token?.refresh && this.app) {
      try {
        await this.#requestToken({
          grant_type: 'refresh_token',
          refresh_token: this.token.refresh,
          client_id: this.app.clientId,
        });
        return;
      } catch {
        // The refresh token expired too: log in again below.
      }
    }
    await this.login();
  }

  /**
   * Authenticated request to the API, with retries: a refused session logs
   * in again, a transient error (panel or cloud unreachable) waits and retries.
   */
  async request(method, path, { query, form } = {}) {
    let lastError;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      await this.#ensureToken();
      const url = new URL(path, API_BASE_URL);
      for (const [key, value] of Object.entries(query ?? {})) {
        url.searchParams.set(key, String(value));
      }
      const headers = { Accept: 'application/json', Authorization: `Bearer ${this.token.access}` };
      const init = { method, headers };
      if (form) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
        init.body = encodeForm(form);
      }
      let response;
      try {
        response = await this.#fetch(url, init);
      } catch (err) {
        lastError = err;
        await this.wait(this.retryDelayMs);
        continue;
      }
      if (response.status === 401) {
        lastError = new TotalConnectError('Total Connect session expired', { status: 401 });
        this.token = null;
        continue;
      }
      if (RETRYABLE_HTTP_STATUSES.includes(response.status)) {
        lastError = new TotalConnectError(
          `Total Connect temporarily unavailable (HTTP ${response.status})`,
          { status: response.status },
        );
        await this.wait(this.retryDelayMs);
        continue;
      }
      const body = await this.#json(response);
      const code = resultCodeOf(body);
      if (SESSION_CODES.includes(code)) {
        lastError = new TotalConnectError('Total Connect session expired', { resultCode: code });
        this.token = null;
        continue;
      }
      if (RETRYABLE_CODES.includes(code)) {
        try {
          checkResultCode(body);
        } catch (err) {
          lastError = err;
        }
        await this.wait(this.retryDelayMs);
        continue;
      }
      checkResultCode(body);
      if (!response.ok) {
        throw new TotalConnectError(`Total Connect error (HTTP ${response.status})`, {
          status: response.status,
        });
      }
      return body;
    }
    throw lastError;
  }

  /** Locations (sites) of the account. */
  async getLocations() {
    if (!this.app) {
      await this.login();
    }
    const body = await this.request('GET', 'api/v3/authentication/sessiondetails', {
      query: { appId: this.app.appId, appVersion: this.app.appVersion },
    });
    return (body.SessionDetailsResult?.Locations ?? []).map(parseLocation);
  }

  /** Partitions of a location: `[{ id, name, armingState }]`. */
  async getPartitions(location) {
    const body = await this.request(
      'GET',
      `api/v1/locations/${location.id}/devices/${location.securityDeviceId}/partitions/config`,
    );
    return (body.Partitions ?? []).map((partition) => ({
      id: partition.PartitionID,
      name: partition.PartitionName ?? null,
      armingState: partition.ArmingState ?? null,
    }));
  }

  /**
   * Zone details of a location, with their type (the full status omits it).
   * Some panels do not support it: an empty list then.
   */
  async getZones(location) {
    try {
      const body = await this.request('GET', `api/v1/locations/${location.id}/partitions/zones/0`);
      return (body.ZoneStatus?.Zones ?? []).map(parseZone);
    } catch (err) {
      if (err.resultCode === RESULT_CODES.FEATURE_NOT_SUPPORTED) {
        return [];
      }
      throw err;
    }
  }

  /** Arming state, panel troubles and zone statuses of a location. */
  async getFullStatus(location) {
    const body = await this.request('GET', `api/v3/locations/${location.id}/partitions/fullStatus`);
    const panel = body.PanelStatus;
    if (!panel || body.ArmingState === undefined) {
      throw new TotalConnectError('Incomplete Total Connect status, retrying at the next refresh');
    }
    return {
      armingState: Number(body.ArmingState),
      acLoss: toBoolean(panel.IsInACLoss),
      lowBattery: toBoolean(panel.IsInLowBattery),
      tampered: toBoolean(panel.IsCoverTampered),
      partitions: (panel.Partitions ?? []).map((partition) => ({
        id: partition.PartitionID,
        armingState: Number(partition.ArmingState),
      })),
      zones: (panel.Zones ?? []).map(parseZone),
    };
  }

  /** Arm the given partitions (`armType`: see ARM_TYPES in model.js). */
  async arm(location, { armType, usercode, partitions }) {
    await this.request(
      'PUT',
      `api/v3/locations/${location.id}/devices/${location.securityDeviceId}/partitions/arm`,
      { form: { armType, userCode: toUsercode(usercode), partitions } },
    );
  }

  /** Disarm the given partitions. */
  async disarm(location, { usercode, partitions }) {
    await this.request(
      'PUT',
      `api/v3/locations/${location.id}/devices/${location.securityDeviceId}/partitions/disArm`,
      { form: { userCode: toUsercode(usercode), partitions } },
    );
  }

  /** Bypass zones until the next disarm. */
  async bypassZones(location, { zoneIds, usercode }) {
    await this.request(
      'PUT',
      `api/v1/locations/${location.id}/devices/${location.securityDeviceId}/bypass`,
      { form: { ZoneIds: zoneIds, UserCode: toUsercode(usercode) } },
    );
  }

  /** Clear every bypass of the given partitions. */
  async clearBypass(location, { usercode, partitions }) {
    await this.request(
      'PUT',
      `api/v2/locations/${location.id}/devices/${location.securityDeviceId}/clearBypass`,
      { form: { userCode: toUsercode(usercode), partitions } },
    );
  }
}

/** The API takes the user code as an integer; -1 when the account needs none. */
export function toUsercode(usercode) {
  const code = String(usercode ?? '').trim() || DEFAULT_USERCODE;
  if (!/^-?\d{1,8}$/.test(code)) {
    throw new UsercodeError('The user code must be made of digits only');
  }
  return Number.parseInt(code, 10);
}
