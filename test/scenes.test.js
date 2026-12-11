import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { TotalConnectService } from '../src/service.js';
import { ARM_ACTION_MODES, createSceneActions } from '../src/scenes.js';
import { panelIds } from '../src/devices/panel.js';
import { zoneIds } from '../src/devices/zone.js';
import { createFakeCloud, fullStatus } from './fixtures.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const declarationOf = (key) => manifest.scene_actions.find((entry) => entry.key === key);
const keysOf = (list) => (list ?? []).map((entry) => entry.key);

async function setup() {
  const cloud = createFakeCloud();
  const gladys = createFakeGladys();
  const timers = { setTimeout: () => ({}), clearTimeout: () => {} };
  const service = new TotalConnectService(gladys, { createClient: cloud.createClient, timers });
  await service.applyConfig({ username: 'someone', password: 'secret', usercode: '1234' });
  // Register the handlers like index.js does, and call them like Gladys does.
  for (const [key, handler] of Object.entries(createSceneActions(service))) {
    gladys.onSceneAction(key, handler);
  }
  const location = service.locations[0];
  return {
    cloud,
    gladys,
    service,
    panel: panelIds(gladys, location).device,
    zone: (index) => zoneIds(gladys, location, location.zones[index]).device,
  };
}

function assertDeclaredOutputs(key, outputs) {
  const declared = keysOf(declarationOf(key).outputs);
  for (const name of Object.keys(outputs)) {
    assert.ok(declared.includes(name), `${key}: output "${name}" is not declared`);
  }
}

test('arm arms the panel in the chosen mode', async () => {
  const { cloud, gladys, panel } = await setup();
  const ack = await gladys.fake.sceneAction('arm', { device: panel, mode: 'home' });
  assert.deepEqual(ack, { success: true, data: { outputs: { previous_state: 'disarmed' } } });
  assertDeclaredOutputs('arm', ack.data.outputs);
  const arm = cloud.apiRequests().find((r) => r.method === 'PUT');
  assert.equal(arm.form.get('armType'), '1');
});

test('every arm mode option of the manifest is handled', () => {
  const options = declarationOf('arm').fields.find((field) => field.key === 'mode').options;
  assert.deepEqual(
    options.map((option) => option.value),
    Object.keys(ARM_ACTION_MODES),
  );
});

test('disarm disarms an armed panel', async () => {
  const { cloud, gladys, service, panel } = await setup();
  cloud.status = fullStatus({ armingState: 10201 });
  await service.refresh();
  const ack = await gladys.fake.sceneAction('disarm', { device: panel });
  assert.deepEqual(ack.data.outputs, { previous_state: 'armed_away' });
  assertDeclaredOutputs('disarm', ack.data.outputs);
  assert.match(cloud.apiRequests().at(-1).path, /disArm$/);
});

test('a failed command fails the action with its reason', async () => {
  const { cloud, gladys, panel } = await setup();
  cloud.commandResult = { ResultCode: -4106 };
  const ack = await gladys.fake.sceneAction('arm', { device: panel, mode: 'away' });
  assert.equal(ack.success, false);
  assert.match(ack.error, /user code/);
});

test('bypass_zone and clear_bypass', async () => {
  const { cloud, gladys, service, panel, zone } = await setup();
  const bypass = await gladys.fake.sceneAction('bypass_zone', { device: zone(0) });
  assert.deepEqual(bypass.data.outputs, { zone: 'Front door' });
  assertDeclaredOutputs('bypass_zone', bypass.data.outputs);

  cloud.status = fullStatus({ zones: { 1: 1 } });
  await service.refresh();
  const clear = await gladys.fake.sceneAction('clear_bypass', { device: panel });
  assert.deepEqual(clear.data.outputs, { cleared_zones: 1 });
  assertDeclaredOutputs('clear_bypass', clear.data.outputs);
});

test('get_status returns the last known state as outputs', async () => {
  const { cloud, gladys, service, panel } = await setup();
  cloud.status = fullStatus({ armingState: 10203, acLoss: true, zones: { 1: 2, 2: 1 } });
  await service.refresh();
  const ack = await gladys.fake.sceneAction('get_status', { device: panel });
  assert.deepEqual(ack.data.outputs, {
    state: 'armed_home',
    triggered: false,
    open_zones: 1,
    bypassed_zones: 1,
    ac_power_lost: true,
    low_battery: false,
  });
  assertDeclaredOutputs('get_status', ack.data.outputs);
});

test('an unknown device fails the action', async () => {
  const { gladys } = await setup();
  const ack = await gladys.fake.sceneAction('get_status', {
    device: 'ext:test-integration:location:1',
  });
  assert.equal(ack.success, false);
});

test('a scene action never fires a scene event itself', async () => {
  const { gladys, panel } = await setup();
  await gladys.fake.sceneAction('arm', { device: panel, mode: 'away' });
  assert.equal(gladys.fake.sceneEvents.length, 0);
});
