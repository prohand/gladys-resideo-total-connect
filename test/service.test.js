import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { COMMAND_REFRESH_DELAY_MS, MESSAGES, TotalConnectService } from '../src/service.js';
import { SCENE_TRIGGERS } from '../src/events.js';
import { panelIds } from '../src/devices/panel.js';
import { zoneIds } from '../src/devices/zone.js';
import { createFakeCloud, fullStatus } from './fixtures.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const CONFIG = { username: 'someone', password: 'secret', usercode: '1234', poll_frequency: 30 };

// Fake timers: the test runs the scheduled refresh by hand.
function createTimers() {
  const timers = {
    pending: null,
    delay: null,
    setTimeout(callback, delay) {
      timers.pending = callback;
      timers.delay = delay;
      return { id: 1 };
    },
    clearTimeout() {
      timers.pending = null;
      timers.delay = null;
    },
  };
  return timers;
}

function setup({ cloud = createFakeCloud(), config = CONFIG } = {}) {
  const gladys = createFakeGladys();
  const timers = createTimers();
  let changes = 0;
  const service = new TotalConnectService(gladys, {
    createClient: cloud.createClient,
    timers,
    onChange: () => {
      changes += 1;
    },
  });
  return { gladys, cloud, service, timers, config, changes: () => changes };
}

test('without credentials, the status asks for them and nothing is requested', async () => {
  const { gladys, cloud, service, timers } = setup();
  await service.applyConfig({});
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.deepEqual(gladys.fake.connectionStatus.message, MESSAGES.NOT_CONFIGURED);
  assert.equal(cloud.requests.length, 0);
  assert.equal(timers.pending, null, 'no refresh scheduled');
});

test('the first refresh publishes the devices, the states and the connection', async () => {
  const { gladys, service, timers } = setup();
  await service.applyConfig(CONFIG);
  assert.equal(gladys.fake.discoveredDevices.length, 5);
  assert.equal(gladys.fake.connectionStatus.connected, true);
  const panel = panelIds(gladys, service.locations[0]);
  assert.equal(gladys.fake.lastState(panel.feature('status')), 'disarmed');
  assert.equal(gladys.fake.sceneEvents.length, 0, 'nothing fired at startup');
  assert.equal(timers.delay, 30_000, 'next refresh at the configured interval');
});

test('a refresh publishes only what changed, and the devices only when they change', async () => {
  const { gladys, service, timers } = setup();
  await service.applyConfig(CONFIG);
  const published = gladys.fake.states.length;
  const discoveries = gladys.fake.requests.filter((r) => r.path.includes('discovered')).length;
  await timers.pending();
  await service.refresh();
  assert.equal(gladys.fake.states.length, published, 'no change, no state');
  assert.equal(
    gladys.fake.requests.filter((r) => r.path.includes('discovered')).length,
    discoveries,
    'no new discovery',
  );
});

test('arming fires arming_state_changed with the previous state', async () => {
  const { gladys, cloud, service } = setup();
  await service.applyConfig(CONFIG);
  cloud.status = fullStatus({ armingState: 10201 });
  await service.refresh();
  const [event] = gladys.fake.sceneEvents;
  assert.equal(event.key, SCENE_TRIGGERS.ARMING_STATE_CHANGED);
  assert.deepEqual(event.data, {
    device: panelIds(gladys, service.locations[0]).device,
    state: 'armed_away',
    previous_state: 'disarmed',
    location: 'Home',
  });
});

test('an alarm fires alarm_triggered with its type and zones, once', async () => {
  const { gladys, cloud, service } = setup();
  await service.applyConfig(CONFIG);
  cloud.status = fullStatus({ armingState: 10207, zones: { 1: 256 } });
  await service.refresh();
  await service.refresh();
  const alarms = gladys.fake.sceneEvents.filter((e) => e.key === SCENE_TRIGGERS.ALARM_TRIGGERED);
  assert.equal(alarms.length, 1, 'one event per transition');
  assert.deepEqual(alarms[0].data, {
    device: panelIds(gladys, service.locations[0]).device,
    alarm_type: 'burglary',
    location: 'Home',
    zones: 'Front door',
  });
});

test('a new trouble fires trouble_detected on the panel or the zone', async () => {
  const { gladys, cloud, service } = setup();
  await service.applyConfig(CONFIG);
  cloud.status = fullStatus({ acLoss: true, zones: { 2: 64 } });
  await service.refresh();
  const location = service.locations[0];
  assert.deepEqual(
    gladys.fake.sceneEvents.map((e) => [e.key, e.data]),
    [
      [
        SCENE_TRIGGERS.TROUBLE_DETECTED,
        { device: panelIds(gladys, location).device, problem: 'ac_loss', name: 'Home' },
      ],
      [
        SCENE_TRIGGERS.TROUBLE_DETECTED,
        {
          device: zoneIds(gladys, location, location.zones[1]).device,
          problem: 'low_battery',
          name: 'Hall motion',
        },
      ],
    ],
  );
});

test('every event only carries keys its trigger declares', async () => {
  const { gladys, cloud, service } = setup();
  await service.applyConfig(CONFIG);
  cloud.status = fullStatus({ armingState: 10212, tampered: true, zones: { 3: 256 + 32 } });
  await service.refresh();
  cloud.failures.push(...Array.from({ length: 3 }, () => ({ status: 503, body: {} })));
  await service.refresh();
  const fired = new Set(gladys.fake.sceneEvents.map((e) => e.key));
  assert.deepEqual([...fired].sort(), Object.values(SCENE_TRIGGERS).sort(), 'all four fired');
  for (const { key, data } of gladys.fake.sceneEvents) {
    const trigger = manifest.scene_triggers.find((entry) => entry.key === key);
    const declared = [...(trigger.fields ?? []), ...(trigger.variables ?? [])].map((f) => f.key);
    for (const [name, value] of Object.entries(data)) {
      assert.ok(declared.includes(name), `${key}: data.${name} is not declared`);
      assert.ok(value === null || typeof value !== 'object', `${key}: data.${name} is flat`);
    }
    for (const field of trigger.fields ?? []) {
      if (field.options && data[field.key] !== undefined) {
        assert.ok(
          field.options.some((option) => option.value === data[field.key]),
          `${key}: ${field.key} "${data[field.key]}" is one of the filter options`,
        );
      }
    }
  }
});

test('losing Total Connect reports it, fires connection_lost once, and recovers', async () => {
  const { gladys, cloud, service, timers } = setup();
  await service.applyConfig(CONFIG);
  const outage = () => Array.from({ length: 3 }, () => ({ status: 503, body: {} }));
  cloud.failures.push(...outage());
  await service.refresh();
  cloud.failures.push(...outage());
  await service.refresh();
  assert.equal(gladys.fake.connectionStatus.connected, false);
  assert.match(gladys.fake.connectionStatus.message.en, /unreachable/);
  const lost = gladys.fake.sceneEvents.filter((e) => e.key === SCENE_TRIGGERS.CONNECTION_LOST);
  assert.equal(lost.length, 1);
  assert.match(lost[0].data.reason, /503/);
  assert.ok(timers.pending, 'still refreshing');
  await service.refresh();
  assert.equal(gladys.fake.connectionStatus.connected, true);
});

test('a refused login stops the refreshes until the credentials change', async () => {
  const cloud = createFakeCloud({ password: 'right' });
  const { gladys, service, timers } = setup({ cloud });
  await service.applyConfig({ ...CONFIG, password: 'wrong' });
  assert.deepEqual(gladys.fake.connectionStatus.message, MESSAGES.AUTH_FAILED);
  assert.equal(timers.pending, null, 'never retried in a loop');
  const logins = cloud.requests.length;
  await service.refresh();
  assert.equal(cloud.requests.length, logins, 'not even on a manual refresh');

  await service.applyConfig({ ...CONFIG, password: 'right' });
  assert.equal(gladys.fake.connectionStatus.connected, true);
  assert.ok(timers.pending);
});

test('changing only the refresh interval keeps the session', async () => {
  const { cloud, service, timers } = setup();
  await service.applyConfig(CONFIG);
  await service.applyConfig({ ...CONFIG, poll_frequency: 120 });
  assert.equal(cloud.tokens, 1, 'no new login');
  assert.equal(timers.delay, 120_000);
});

test('the arming mode select arms and disarms the location', async () => {
  const { gladys, cloud, service, timers } = setup();
  await service.applyConfig(CONFIG);
  const panel = panelIds(gladys, service.locations[0]);
  await service.setValue(
    { external_id: panel.device },
    { external_id: panel.feature('mode') },
    'armed_night',
  );
  const [arm] = cloud.apiRequests().filter((r) => r.method === 'PUT');
  assert.match(arm.path, /partitions\/arm$/);
  assert.equal(arm.form.get('armType'), '4');
  assert.equal(arm.form.get('userCode'), '1234');
  assert.equal(timers.delay, COMMAND_REFRESH_DELAY_MS, 'refreshed soon after the command');

  cloud.status = fullStatus({ armingState: 10218 });
  await timers.pending();
  await service.setValue(
    { external_id: panel.device },
    { external_id: panel.feature('mode') },
    'disarmed',
  );
  const disarm = cloud
    .apiRequests()
    .filter((r) => r.method === 'PUT')
    .at(-1);
  assert.match(disarm.path, /partitions\/disArm$/);
});

test('disarming a disarmed panel sends nothing', async () => {
  const { gladys, cloud, service } = setup();
  await service.applyConfig(CONFIG);
  const { previousState } = await service.setMode(
    panelIds(gladys, service.locations[0]).device,
    'disarmed',
  );
  assert.equal(previousState, 'disarmed');
  assert.equal(cloud.apiRequests().filter((r) => r.method === 'PUT').length, 0);
});

test('only the arming mode can be controlled, with a known mode', async () => {
  const { gladys, service } = setup();
  await service.applyConfig(CONFIG);
  const location = service.locations[0];
  const panel = panelIds(gladys, location);
  await assert.rejects(
    service.setValue({ external_id: panel.device }, { external_id: panel.feature('alarm') }, 1),
    /cannot be controlled/,
  );
  await assert.rejects(
    service.setValue(
      { external_id: panel.device },
      { external_id: panel.feature('mode') },
      'party',
    ),
    /Unknown arming mode/,
  );
  const zone = zoneIds(gladys, location, location.zones[0]);
  await assert.rejects(
    service.setValue({ external_id: zone.device }, { external_id: zone.feature('opening') }, 1),
    /cannot be controlled/,
  );
  await assert.rejects(service.setMode('ext:test-integration:location:1', 'disarmed'), /Unknown/);
});

test('a refused command reaches the user', async () => {
  const { gladys, cloud, service } = setup();
  await service.applyConfig(CONFIG);
  cloud.commandResult = { ResultCode: -4502 };
  await assert.rejects(
    service.setMode(panelIds(gladys, service.locations[0]).device, 'armed_away'),
    /is a zone open/,
  );
});

test('bypass_zone checks the zone, clear_bypass counts the zones', async () => {
  const { gladys, cloud, service } = setup();
  await service.applyConfig(CONFIG);
  const location = service.locations[0];
  const door = zoneIds(gladys, location, location.zones[0]).device;
  const smoke = zoneIds(gladys, location, location.zones[2]).device;
  assert.equal((await service.bypassZone(door)).name, 'Front door');
  await assert.rejects(service.bypassZone(smoke), /cannot be bypassed/);
  await assert.rejects(service.bypassZone(panelIds(gladys, location).device), /Choose a zone/);

  assert.equal(await service.clearBypass(panelIds(gladys, location).device), 0, 'nothing to clear');
  cloud.status = fullStatus({ zones: { 1: 1 } });
  await service.refresh();
  assert.equal(await service.clearBypass(door), 1, 'a zone points at its location');
  assert.match(cloud.apiRequests().at(-1).path, /clearBypass$/);
});

test('the widgets are only nudged when something changed', async () => {
  const { cloud, service, changes } = setup();
  await service.applyConfig(CONFIG);
  assert.equal(changes(), 1);
  await service.refresh();
  assert.equal(changes(), 1);
  cloud.status = fullStatus({ armingState: 10201 });
  await service.refresh();
  assert.equal(changes(), 2);
});

test('a scan publishes the devices again, even unchanged', async () => {
  const { gladys, service } = setup();
  await service.applyConfig(CONFIG);
  const before = gladys.fake.requests.filter((r) => r.path.includes('discovered')).length;
  await service.refresh({ publishDevices: true });
  assert.equal(
    gladys.fake.requests.filter((r) => r.path.includes('discovered')).length,
    before + 1,
  );
});

test('stop cancels the next refresh, start resumes it', async () => {
  const { service, timers } = setup();
  await service.applyConfig(CONFIG);
  service.stop();
  assert.equal(timers.pending, null);
  await service.start();
  assert.ok(timers.pending);
});

test('testConnection retries a refused login and lists the locations', async () => {
  const cloud = createFakeCloud({ password: 'right' });
  const { service } = setup({ cloud });
  await service.applyConfig({ ...CONFIG, password: 'wrong' });
  await assert.rejects(service.testConnection(), /refused the login/);
  cloud.loginResult = null;
  const fresh = setup();
  await fresh.service.applyConfig(CONFIG);
  const locations = await fresh.service.testConnection();
  assert.equal(locations.length, 1);
  await assert.rejects(setup().service.testConnection(), /username and password/);
});
