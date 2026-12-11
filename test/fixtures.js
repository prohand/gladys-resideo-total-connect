// -----------------------------------------------------------------------------
// Test fixtures: a fake Total Connect cloud (no network), answering like the
// real API (shapes taken from the total-connect-client test fixtures).
// -----------------------------------------------------------------------------

import { constants, generateKeyPairSync, privateDecrypt } from 'node:crypto';
import { TotalConnectClient } from '../src/totalconnect/client.js';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 1024 });

// The API publishes its key as the base64 body of a PEM, without the armor.
const PUBLIC_KEY_BODY = publicKey
  .export({ type: 'spki', format: 'pem' })
  .replace(/-----[A-Z ]+-----/g, '')
  .replace(/\s+/g, '');

/**
 * Decrypt a credential encrypted with RSA PKCS#1 v1.5. Node refuses the
 * PKCS#1 v1.5 padding on a private decryption, so it is removed by hand:
 * 0x00 0x02 <random non-zero bytes> 0x00 <message>.
 */
export function decryptCredential(base64) {
  const block = privateDecrypt(
    { key: privateKey, padding: constants.RSA_NO_PADDING },
    Buffer.from(base64, 'base64'),
  );
  if (block[0] !== 0x00 || block[1] !== 0x02) {
    throw new Error('not a PKCS#1 v1.5 block');
  }
  return block.subarray(block.indexOf(0x00, 2) + 1).toString('utf8');
}

export const APP_CONFIG = {
  RevisionNumber: '5.38',
  version: '5.38.0.123',
  AppConfig: [{ tc2APIKey: PUBLIC_KEY_BODY, tc2ClientId: 'client-id' }],
  brandInfo: [
    { BrandName: 'other', AppID: 1 },
    { BrandName: 'totalconnect', AppID: 16808 },
  ],
};

export const LOCATION_ID = 123456;
export const SECURITY_DEVICE_ID = 987654;

export const SESSION_DETAILS = {
  ResultCode: 0,
  SessionDetailsResult: {
    ModuleFlags: 'A=1,B=2',
    UserInfo: { UserID: 1, Username: 'someone' },
    Locations: [
      {
        LocationID: LOCATION_ID,
        LocationName: 'Home',
        PhotoURL: '',
        LocationModuleFlags: 'Security=1',
        SecurityDeviceID: SECURITY_DEVICE_ID,
        DeviceList: [],
      },
    ],
  },
};

export const PARTITIONS = {
  ResultCode: 0,
  Partitions: [{ PartitionID: 1, PartitionName: 'Partition 1', ArmingState: 10200 }],
};

// Zone details: they carry the zone types the full status omits.
export const ZONES = {
  ResultCode: 0,
  ZoneStatus: {
    Zones: [
      {
        ZoneID: 1,
        ZoneDescription: 'Front door',
        ZoneStatus: 0,
        ZoneTypeId: 1,
        CanBeBypassed: true,
        PartitionId: 1,
      },
      {
        ZoneID: 2,
        ZoneDescription: 'Hall motion',
        ZoneStatus: 0,
        ZoneTypeId: 4,
        CanBeBypassed: true,
        PartitionId: 1,
      },
      {
        ZoneID: 3,
        ZoneDescription: 'Kitchen smoke',
        ZoneStatus: 0,
        ZoneTypeId: 9,
        CanBeBypassed: false,
        PartitionId: 1,
      },
      {
        ZoneID: 4,
        ZoneDescription: 'Keyfob',
        ZoneStatus: 0,
        ZoneTypeId: 21,
        CanBeBypassed: false,
        PartitionId: 1,
      },
    ],
  },
};

/** A full status answer: `armingState` and per-zone `ZoneStatus` flags. */
export function fullStatus({
  armingState = 10200,
  zones = {},
  acLoss = false,
  lowBattery = false,
  tampered = false,
} = {}) {
  return {
    ResultCode: 0,
    ArmingState: armingState,
    PanelStatus: {
      IsInACLoss: acLoss,
      IsInLowBattery: lowBattery,
      IsCoverTampered: tampered,
      Partitions: [{ PartitionID: 1, ArmingState: armingState }],
      Zones: ZONES.ZoneStatus.Zones.map((zone) => ({
        ZoneID: zone.ZoneID,
        ZoneDescription: zone.ZoneDescription,
        ZoneStatus: zones[zone.ZoneID] ?? 0,
        CanBeBypassed: zone.CanBeBypassed,
        PartitionId: 1,
      })),
    },
  };
}

const json = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

/**
 * A fake Total Connect cloud. `cloud.status` is the next full status answer;
 * `cloud.requests` records every request (method, path, form, auth).
 */
export function createFakeCloud({ password = 'secret' } = {}) {
  const cloud = {
    status: fullStatus(),
    requests: [],
    tokens: 0,
    // Answer of the next command (arm, disarm, bypass...).
    commandResult: { ResultCode: 4500 },
    // Set to make the next API requests fail this many times.
    failures: [],
    loginResult: null,
  };

  cloud.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    const form = init.body ? new URLSearchParams(String(init.body)) : null;
    const request = {
      method: init.method ?? 'GET',
      url,
      path: url.pathname,
      form,
      authorization: init.headers?.Authorization,
    };
    cloud.requests.push(request);

    if (url.href === 'https://totalconnect2.com/application.config.json') {
      return json(200, APP_CONFIG);
    }
    if (url.href === 'https://rs.alarmnet.com/TC2API.Auth/token') {
      if (cloud.loginResult) {
        return json(cloud.loginResult.status, cloud.loginResult.body);
      }
      if (form.get('grant_type') === 'password') {
        if (decryptCredential(form.get('password')) !== password) {
          return json(400, { error: '-50004', error_description: 'bad password' });
        }
      }
      cloud.tokens += 1;
      return json(200, {
        access_token: `token-${cloud.tokens}`,
        refresh_token: `refresh-${cloud.tokens}`,
        expires_in: 3600,
      });
    }

    const failure = cloud.failures.shift();
    if (failure) {
      return typeof failure === 'function' ? failure(request) : json(failure.status, failure.body);
    }
    const base = '/TC2API.TCResource/';
    const path = url.pathname.slice(base.length);
    if (path === 'api/v3/authentication/sessiondetails') return json(200, SESSION_DETAILS);
    if (path.endsWith('/partitions/config')) return json(200, PARTITIONS);
    if (path.endsWith('/partitions/zones/0')) return json(200, ZONES);
    if (path.endsWith('/partitions/fullStatus')) return json(200, cloud.status);
    if (request.method === 'PUT') return json(200, cloud.commandResult);
    return json(404, { ResultCode: -1 });
  };

  cloud.apiRequests = () =>
    cloud.requests.filter(
      (request) => request.url.hostname === 'rs.alarmnet.com' && !request.path.includes('Auth'),
    );

  cloud.createClient = (options) =>
    new TotalConnectClient({ ...options, fetch: cloud.fetch, wait: async () => {} });

  return cloud;
}

export { json as jsonResponse };
