import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { MESSAGES, TotalConnectService } from '../src/service.js';
import {
  ALARM_PANEL_WIDGET,
  WIDGET_KEYS,
  createWidgets,
  refreshWidgets,
  zoneBadge,
} from '../src/widgets.js';
import { panelIds } from '../src/devices/panel.js';
import { createFakeCloud, fullStatus } from './fixtures.js';

const CONFIG = { username: 'someone', password: 'secret', usercode: '1234' };

async function setup({ config = CONFIG, cloud = createFakeCloud() } = {}) {
  const gladys = createFakeGladys();
  const timers = { setTimeout: () => ({}), clearTimeout: () => {} };
  const service = new TotalConnectService(gladys, { createClient: cloud.createClient, timers });
  await service.applyConfig(config);
  // Register the handlers like index.js does, and call them like Gladys does.
  for (const [key, widget] of Object.entries(createWidgets(service))) {
    gladys.onWidgetGet(key, widget.get);
    gladys.onWidgetAction(key, widget.action);
  }
  const get = async (settings = {}) => {
    const ack = await gladys.fake.widgetGet(ALARM_PANEL_WIDGET, { settings });
    assert.equal(ack.success, true, ack.error);
    return ack.data.content;
  };
  const tap = (actionKey, params, settings = {}) =>
    gladys.fake.widgetAction(ALARM_PANEL_WIDGET, actionKey, params, { settings });
  return { gladys, cloud, service, get, tap };
}

const buttonsOf = (content) => content.components.filter((c) => c.type === 'button');

test('the content is rendered exactly as sent', async () => {
  const { get } = await setup();
  assert.deepEqual(validateWidgetContent(await get()), []);
  assert.deepEqual(validateWidgetContent(await get({ allow_disarm: true })), []);
});

test('a busy panel content is valid too, and puts the urgent zones first', async () => {
  const { cloud, service, get } = await setup();
  cloud.status = fullStatus({
    armingState: 10207,
    acLoss: true,
    lowBattery: true,
    tampered: true,
    zones: { 1: 1, 2: 64, 3: 256, 4: 16 },
  });
  await service.refresh();
  const content = await get({ allow_disarm: true });
  assert.deepEqual(validateWidgetContent(content), []);
  const status = content.components.find((c) => c.type === 'status');
  assert.equal(status.items[0].value.en, 'ALARM (intrusion)');
  assert.equal(status.items[0].color, 'danger');
  const list = content.components.find((c) => c.type === 'card-list');
  assert.deepEqual(
    list.items.map((item) => item.title),
    ['Kitchen smoke', 'Keyfob', 'Front door', 'Hall motion'],
  );
});

test('every text of the content is in English, French, German and Spanish', async () => {
  const { get } = await setup();
  const content = await get({ allow_disarm: true });
  const texts = [];
  const walk = (value) => {
    if (value && typeof value === 'object' && 'en' in value) {
      texts.push(value);
    } else if (value && typeof value === 'object') {
      Object.values(value).forEach(walk);
    }
  };
  walk(content);
  assert.ok(texts.length > 10);
  for (const text of texts) {
    assert.deepEqual(Object.keys(text).sort(), ['de', 'en', 'es', 'fr'], JSON.stringify(text));
  }
});

test('the Disarm button only shows when the widget settings allow it', async () => {
  const { get } = await setup();
  assert.deepEqual(
    buttonsOf(await get()).map((b) => b.action.key),
    ['arm_away', 'arm_home', 'arm_night'],
  );
  const withDisarm = buttonsOf(await get({ allow_disarm: true }));
  const disarm = withDisarm.find((b) => b.action.key === 'disarm');
  assert.equal(disarm.action.confirm, true, 'asks before disarming');
});

test('the buttons arm the location, with a toast', async () => {
  const { cloud, get, tap } = await setup();
  for (const { action } of buttonsOf(await get())) {
    const ack = await tap(action.key, action.params);
    assert.equal(ack.success, true, ack.error);
    assert.match(JSON.stringify(ack.data), /Command sent/, 'a toast');
  }
  assert.deepEqual(
    cloud
      .apiRequests()
      .filter((r) => r.method === 'PUT')
      .map((r) => r.form.get('armType')),
    ['0', '1', '4'],
  );
});

test('disarming from the widget is refused unless allowed', async () => {
  const { cloud, service, get, tap, gladys } = await setup();
  cloud.status = fullStatus({ armingState: 10201 });
  await service.refresh();
  const params = { device: panelIds(gladys, service.locations[0]).device };
  const refused = await tap('disarm', params);
  assert.equal(refused.success, false);
  assert.match(refused.error, /disabled/);
  assert.equal(cloud.apiRequests().filter((r) => r.method === 'PUT').length, 0);

  const disarm = buttonsOf(await get({ allow_disarm: true })).find(
    (b) => b.action.key === 'disarm',
  );
  const ack = await tap('disarm', disarm.action.params, { allow_disarm: true });
  assert.equal(ack.success, true, ack.error);
  assert.match(cloud.apiRequests().at(-1).path, /disArm$/);
});

test('an unknown widget action fails', async () => {
  const { tap } = await setup();
  const ack = await tap('unknown', {});
  assert.equal(ack.success, false);
  assert.match(ack.error, /Unknown widget action/);
});

test('without configuration, the widget says what to do', async () => {
  const { get } = await setup({ config: {} });
  const content = await get();
  assert.deepEqual(validateWidgetContent(content), []);
  assert.deepEqual(content.components[0].text, MESSAGES.NOT_CONFIGURED);
});

test('a refused login shows in the widget', async () => {
  const { get } = await setup({ cloud: createFakeCloud({ password: 'other' }) });
  const content = await get();
  assert.deepEqual(content.components[0].text, MESSAGES.AUTH_FAILED);
});

test('zone badges rank the urgency', () => {
  const base = { kind: 'opening' };
  assert.equal(zoneBadge({ ...base, triggered: true }).severity, 0);
  assert.equal(zoneBadge({ ...base, faulted: true }).text.en, 'Open');
  assert.equal(zoneBadge({ kind: 'smoke', faulted: true }).text.en, 'Detected');
  assert.equal(zoneBadge(base).text.en, 'OK');
});

test('refreshWidgets nudges every widget', () => {
  const gladys = createFakeGladys();
  refreshWidgets(gladys);
  assert.deepEqual(gladys.fake.widgetRefreshes, WIDGET_KEYS);
});
