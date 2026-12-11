import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { TotalConnectAccount } from '../src/totalconnect/account.js';
import {
  buildDevices,
  buildStates,
  devicesSignature,
  resolveExternalId,
} from '../src/devices/index.js';
import { MODE_OPTIONS, PANEL_FEATURES, panelIds } from '../src/devices/panel.js';
import { zoneIds } from '../src/devices/zone.js';
import { LOCATION_ID, createFakeCloud, fullStatus } from './fixtures.js';

async function snapshotOf(status) {
  const cloud = createFakeCloud();
  if (status) {
    cloud.status = status;
  }
  const account = new TotalConnectAccount(
    cloud.createClient({ username: 'someone', password: 'secret' }),
  );
  return account.snapshot();
}

test('the account snapshot merges the zone types into the status', async () => {
  const [location] = await snapshotOf(fullStatus({ armingState: 10201, zones: { 1: 2 } }));
  assert.equal(location.id, LOCATION_ID);
  assert.equal(location.name, 'Home');
  assert.equal(location.state, 'armed_away');
  assert.deepEqual(location.partitionIds, [1]);
  assert.deepEqual(
    location.zones.map((zone) => [zone.name, zone.kind]),
    [
      ['Front door', 'opening'],
      ['Hall motion', 'motion'],
      ['Kitchen smoke', 'smoke'],
      ['Keyfob', 'button'],
    ],
  );
  assert.equal(location.zones[0].faulted, true);
});

test('one panel per location and one device per zone', async () => {
  const gladys = createFakeGladys();
  const devices = buildDevices(gladys, await snapshotOf());
  assert.equal(devices.length, 5);
  assert.equal(devices[0].name, 'Home alarm');
  assert.equal(devices[0].external_id, `ext:test-integration:location:${LOCATION_ID}`);
  assert.equal(devices[1].external_id, `ext:test-integration:zone:${LOCATION_ID}-1`);
  const ids = devices.map((device) => device.external_id);
  assert.equal(new Set(ids).size, ids.length, 'unique external ids');
});

test('Gladys accepts the discovery payload', async () => {
  const gladys = createFakeGladys();
  await gladys.publishDiscoveredDevices(buildDevices(gladys, await snapshotOf()));
  assert.equal(gladys.fake.discoveredDevices.length, 5);
});

test('every feature carries the columns Gladys needs to create it', async () => {
  const gladys = createFakeGladys();
  for (const device of buildDevices(gladys, await snapshotOf())) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name ?? feature.external_id}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min must be a finite number`);
      assert.ok(Number.isFinite(feature.max), `${where}: max must be a finite number`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
  }
});

test('no device is polled by Gladys: the integration refreshes them itself', async () => {
  const gladys = createFakeGladys();
  for (const device of buildDevices(gladys, await snapshotOf())) {
    assert.equal(device.poll_frequency, undefined, device.name);
  }
});

test('the panel arming mode is a select of the modes a user can pick', async () => {
  const gladys = createFakeGladys();
  const [panel] = buildDevices(gladys, await snapshotOf());
  const mode = panel.features.find((f) => f.external_id.endsWith(`:${PANEL_FEATURES.MODE}`));
  assert.equal(mode.category, DEVICE_FEATURE_CATEGORIES.TEXT);
  assert.equal(mode.type, DEVICE_FEATURE_TYPES.TEXT.SELECT);
  assert.equal(mode.read_only, false);
  assert.deepEqual(
    mode.supported_options.map((option) => option.value),
    MODE_OPTIONS.map((option) => option.value),
  );
});

test('each zone kind gets its sensor category; a button has none', async () => {
  const gladys = createFakeGladys();
  const [, door, motion, smoke, keyfob] = buildDevices(gladys, await snapshotOf());
  assert.equal(door.features[0].category, DEVICE_FEATURE_CATEGORIES.OPENING_SENSOR);
  assert.equal(motion.features[0].category, DEVICE_FEATURE_CATEGORIES.MOTION_SENSOR);
  assert.equal(smoke.features[0].category, DEVICE_FEATURE_CATEGORIES.SMOKE_SENSOR);
  assert.deepEqual(
    keyfob.features.map((feature) => feature.category),
    [DEVICE_FEATURE_CATEGORIES.TAMPER, DEVICE_FEATURE_CATEGORIES.BATTERY_LOW],
  );
});

test('the states follow the snapshot, and Gladys accepts them', async () => {
  const gladys = createFakeGladys();
  const locations = await snapshotOf(
    fullStatus({ armingState: 10203, lowBattery: true, zones: { 1: 2, 2: 16 } }),
  );
  await gladys.publishStates(buildStates(gladys, locations));
  const [location] = locations;
  const panel = panelIds(gladys, location);
  assert.equal(gladys.fake.lastState(panel.feature('mode')), 'armed_home');
  assert.equal(gladys.fake.lastState(panel.feature('status')), 'armed_home');
  assert.equal(gladys.fake.lastState(panel.feature('alarm')), 0);
  assert.equal(gladys.fake.lastState(panel.feature('low-battery')), 1);
  const door = zoneIds(gladys, location, location.zones[0]);
  assert.equal(gladys.fake.lastState(door.feature('opening')), 1);
  const motion = zoneIds(gladys, location, location.zones[1]);
  assert.equal(gladys.fake.lastState(motion.feature('motion')), 0);
  assert.equal(gladys.fake.lastState(motion.feature('tamper')), 1);
});

test('a triggered panel sounds, and keeps its last arming mode', async () => {
  const gladys = createFakeGladys();
  const locations = await snapshotOf(fullStatus({ armingState: 10207, zones: { 1: 256 } }));
  const states = buildStates(gladys, locations);
  const panel = panelIds(gladys, locations[0]);
  assert.ok(!states.some((s) => s.device_feature_external_id === panel.feature('mode')));
  assert.equal(
    states.find((s) => s.device_feature_external_id === panel.feature('status')).text,
    'triggered',
  );
  assert.equal(
    states.find((s) => s.device_feature_external_id === panel.feature('alarm')).state,
    1,
  );
  const door = zoneIds(gladys, locations[0], locations[0].zones[0]);
  assert.equal(
    states.find((s) => s.device_feature_external_id === door.feature('opening')).state,
    1,
  );
});

test('resolveExternalId finds the location and zone of a device or feature', async () => {
  const gladys = createFakeGladys();
  const locations = await snapshotOf();
  const [location] = locations;
  const panel = panelIds(gladys, location);
  assert.equal(resolveExternalId(gladys, locations, panel.device).location, location);
  assert.equal(resolveExternalId(gladys, locations, panel.feature('mode')).featureKey, 'mode');
  const zone = resolveExternalId(
    gladys,
    locations,
    zoneIds(gladys, location, location.zones[2]).device,
  );
  assert.equal(zone.zone.name, 'Kitchen smoke');
  assert.equal(zone.location, location);
  assert.equal(resolveExternalId(gladys, locations, 'ext:other:location:1'), null);
  assert.equal(resolveExternalId(gladys, locations, 'ext:test-integration:zone:nodash'), null);
  assert.equal(
    resolveExternalId(gladys, locations, `ext:test-integration:zone:${LOCATION_ID}-99`),
    null,
  );
  assert.equal(resolveExternalId(gladys, locations, undefined), null);
});

test('the device signature changes with the zones, not with their states', async () => {
  const quiet = await snapshotOf();
  const busy = await snapshotOf(fullStatus({ armingState: 10201, zones: { 1: 2 } }));
  assert.equal(devicesSignature(quiet), devicesSignature(busy));
  const renamed = structuredClone(quiet);
  renamed[0].zones[0].name = 'Back door';
  assert.notEqual(devicesSignature(quiet), devicesSignature(renamed));
});
