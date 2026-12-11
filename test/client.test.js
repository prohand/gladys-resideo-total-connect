import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AuthenticationError,
  TotalConnectClient,
  TotalConnectError,
  UsercodeError,
  checkResultCode,
  encodeForm,
  parseAppConfig,
  resultCodeOf,
  toUsercode,
} from '../src/totalconnect/client.js';
import {
  APP_CONFIG,
  LOCATION_ID,
  SECURITY_DEVICE_ID,
  createFakeCloud,
  decryptCredential,
  fullStatus,
  jsonResponse,
} from './fixtures.js';

const location = { id: LOCATION_ID, securityDeviceId: SECURITY_DEVICE_ID };

test('the login sends the credentials RSA-encrypted with the key of the API', async () => {
  const cloud = createFakeCloud();
  const client = cloud.createClient({ username: 'someone', password: 'secret' });
  await client.login();
  const token = cloud.requests.find((r) => r.path === '/TC2API.Auth/token');
  assert.equal(token.method, 'POST');
  assert.equal(token.form.get('grant_type'), 'password');
  assert.equal(token.form.get('client_id'), 'client-id');
  assert.equal(decryptCredential(token.form.get('username')), 'someone');
  assert.equal(decryptCredential(token.form.get('password')), 'secret');
  assert.ok(!token.form.toString().includes('secret'), 'never in clear text');
  assert.equal(client.loggedIn, true);
});

test('a refused password is an AuthenticationError', async () => {
  const cloud = createFakeCloud({ password: 'right' });
  const client = cloud.createClient({ username: 'someone', password: 'wrong' });
  await assert.rejects(client.login(), AuthenticationError);
  assert.equal(client.loggedIn, false);
});

test('missing credentials fail before any request', async () => {
  const cloud = createFakeCloud();
  const client = cloud.createClient({ username: '', password: '' });
  await assert.rejects(client.login(), AuthenticationError);
  assert.equal(cloud.requests.length, 0);
});

test('the password never shows when the client is logged', async () => {
  const cloud = createFakeCloud();
  const client = cloud.createClient({ username: 'someone', password: 'secret' });
  await client.login();
  assert.ok(!JSON.stringify(client).includes('secret'));
  assert.ok(!JSON.stringify(client).includes('token-1'));
});

test('parseAppConfig reads the client id, app id, version and key', () => {
  const app = parseAppConfig(APP_CONFIG);
  assert.equal(app.clientId, 'client-id');
  assert.equal(app.appId, 16808);
  assert.equal(app.appVersion, '5.38.123');
  assert.match(app.publicKeyPem, /^-----BEGIN PUBLIC KEY-----\n/);
  assert.throws(() => parseAppConfig({}), TotalConnectError);
});

test('the requests carry the bearer token and the session parameters', async () => {
  const cloud = createFakeCloud();
  const client = cloud.createClient({ username: 'someone', password: 'secret' });
  const locations = await client.getLocations();
  assert.deepEqual(locations, [
    { id: LOCATION_ID, name: 'Home', securityDeviceId: SECURITY_DEVICE_ID },
  ]);
  const [session] = cloud.apiRequests();
  assert.equal(session.authorization, 'Bearer token-1');
  assert.equal(session.url.searchParams.get('appId'), '16808');
  assert.equal(session.url.searchParams.get('appVersion'), '5.38.123');
});

test('getFullStatus reads the arming state, the troubles and the zones', async () => {
  const cloud = createFakeCloud();
  cloud.status = fullStatus({ armingState: 10201, acLoss: true, zones: { 1: 2 } });
  const client = cloud.createClient({ username: 'someone', password: 'secret' });
  const status = await client.getFullStatus(location);
  assert.equal(status.armingState, 10201);
  assert.equal(status.acLoss, true);
  assert.equal(status.lowBattery, false);
  assert.equal(status.zones.find((zone) => zone.id === 1).status, 2);
});

test('an incomplete status is an error, not an empty panel', async () => {
  const cloud = createFakeCloud();
  cloud.status = { ResultCode: 0 };
  const client = cloud.createClient({ username: 'someone', password: 'secret' });
  await assert.rejects(client.getFullStatus(location), /Incomplete/);
});

test('arm sends the arm type, the user code and every partition', async () => {
  const cloud = createFakeCloud();
  const client = cloud.createClient({ username: 'someone', password: 'secret' });
  await client.arm(location, { armType: 0, usercode: '1234', partitions: [1, 2] });
  const [arm] = cloud.apiRequests();
  assert.equal(arm.method, 'PUT');
  assert.equal(
    arm.path,
    `/TC2API.TCResource/api/v3/locations/${LOCATION_ID}/devices/${SECURITY_DEVICE_ID}/partitions/arm`,
  );
  assert.equal(arm.form.get('armType'), '0');
  assert.equal(arm.form.get('userCode'), '1234');
  assert.deepEqual(arm.form.getAll('partitions'), ['1', '2']);
});

test('disarm, bypass and clear bypass reach their endpoints', async () => {
  const cloud = createFakeCloud();
  const client = cloud.createClient({ username: 'someone', password: 'secret' });
  await client.disarm(location, { usercode: '', partitions: [1] });
  await client.bypassZones(location, { zoneIds: [3], usercode: '1234' });
  await client.clearBypass(location, { usercode: '1234', partitions: [1] });
  const [disarm, bypass, clear] = cloud.apiRequests();
  assert.match(disarm.path, /partitions\/disArm$/);
  assert.equal(disarm.form.get('userCode'), '-1', 'no user code: -1');
  assert.match(bypass.path, /api\/v1\/.*\/bypass$/);
  assert.deepEqual(bypass.form.getAll('ZoneIds'), ['3']);
  assert.match(clear.path, /api\/v2\/.*\/clearBypass$/);
});

test('an expired session logs in again and retries', async () => {
  const cloud = createFakeCloud();
  const client = cloud.createClient({ username: 'someone', password: 'secret' });
  await client.login();
  cloud.failures.push({ status: 401, body: {} });
  await client.getFullStatus(location);
  assert.equal(cloud.tokens, 2, 'a new token was requested');
  const statuses = cloud.apiRequests();
  assert.equal(statuses.at(-1).authorization, 'Bearer token-2');
});

test('an invalid session result code logs in again too', async () => {
  const cloud = createFakeCloud();
  const client = cloud.createClient({ username: 'someone', password: 'secret' });
  await client.login();
  cloud.failures.push({ status: 200, body: { ResultCode: -102 } });
  await client.getFullStatus(location);
  assert.equal(cloud.tokens, 2);
});

test('a panel that does not answer is retried, then reported', async () => {
  const cloud = createFakeCloud();
  const client = cloud.createClient({ username: 'someone', password: 'secret' });
  cloud.failures.push({ status: 200, body: { ResultCode: -4104 } });
  await client.getFullStatus(location);

  cloud.failures.push(
    ...Array.from({ length: 3 }, () => ({ status: 200, body: { ResultCode: -4104 } })),
  );
  await assert.rejects(client.getFullStatus(location), /could not reach the panel/);
});

test('a network error is retried, then reported as unreachable', async () => {
  const cloud = createFakeCloud();
  const client = cloud.createClient({ username: 'someone', password: 'secret' });
  await client.login();
  const boom = () => {
    throw new Error('ECONNRESET');
  };
  cloud.failures.push(boom, boom, boom);
  await assert.rejects(client.getFullStatus(location), /unreachable: ECONNRESET/);
});

test('an expired token is refreshed with the refresh token', async () => {
  let now = 0;
  const cloud = createFakeCloud();
  const client = new TotalConnectClient({
    username: 'someone',
    password: 'secret',
    fetch: cloud.fetch,
    wait: async () => {},
    now: () => now,
  });
  await client.getFullStatus(location);
  now = 3600 * 1000;
  await client.getFullStatus(location);
  const refresh = cloud.requests.filter((r) => r.form?.get('grant_type') === 'refresh_token');
  assert.equal(refresh.length, 1);
  assert.equal(refresh[0].form.get('refresh_token'), 'refresh-1');
});

test('a wrong user code is a UsercodeError', async () => {
  const cloud = createFakeCloud();
  cloud.commandResult = { ResultCode: -4106 };
  const client = cloud.createClient({ username: 'someone', password: 'secret' });
  await assert.rejects(
    client.disarm(location, { usercode: '0000', partitions: [1] }),
    UsercodeError,
  );
});

test('checkResultCode accepts 0 and 4500, explains the failures', () => {
  checkResultCode({ ResultCode: 0 });
  checkResultCode({ ResultCode: 4500 });
  checkResultCode({});
  assert.throws(() => checkResultCode({ ResultCode: -50004 }), AuthenticationError);
  assert.throws(() => checkResultCode({ ResultCode: -123 }), /account locked/);
  assert.throws(() => checkResultCode({ ResultCode: -4502 }), /refused the command/);
  assert.throws(() => checkResultCode({ ResultCode: -4504 }), /bypass/);
  assert.throws(() => checkResultCode({ ResultCode: -9999, ResultData: 'boom' }), /-9999 \(boom\)/);
});

test('resultCodeOf reads ResultCode, then the token error', () => {
  assert.equal(resultCodeOf({ ResultCode: -102 }), -102);
  assert.equal(resultCodeOf({ error: '-50004' }), -50004);
  assert.equal(resultCodeOf({ ResultCode: 0 }), 0);
  assert.equal(resultCodeOf({ error: 'invalid_grant' }), undefined);
});

test('encodeForm repeats the keys of a list', () => {
  assert.equal(encodeForm({ a: [1, 2], b: 'x' }).toString(), 'a=1&a=2&b=x');
});

test('toUsercode takes digits, and -1 when empty', () => {
  assert.equal(toUsercode(''), -1);
  assert.equal(toUsercode(' 1234 '), 1234);
  assert.throws(() => toUsercode('12a4'), UsercodeError);
});

test('a non-JSON answer is a clear error', async () => {
  const cloud = createFakeCloud();
  const client = cloud.createClient({ username: 'someone', password: 'secret' });
  cloud.failures.push(() => ({
    ok: false,
    status: 418,
    json: async () => {
      throw new SyntaxError('Unexpected token');
    },
  }));
  await assert.rejects(
    client.getFullStatus(location),
    /Unexpected Total Connect answer \(HTTP 418\)/,
  );
});

test('jsonResponse helper mimics fetch', async () => {
  const response = jsonResponse(200, { a: 1 });
  assert.equal(response.ok, true);
  assert.deepEqual(await response.json(), { a: 1 });
});
