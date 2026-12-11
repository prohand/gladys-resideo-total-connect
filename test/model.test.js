import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALARM_STATES,
  ZONE_KINDS,
  alarmStateOf,
  alarmTypeOf,
  zoneFlagsOf,
  zoneKindOf,
} from '../src/totalconnect/model.js';

test('the raw arming states read like the Home Assistant alarm panel', () => {
  assert.equal(alarmStateOf(10200), ALARM_STATES.DISARMED);
  assert.equal(alarmStateOf(10211), ALARM_STATES.DISARMED);
  assert.equal(alarmStateOf(10201), ALARM_STATES.ARMED_AWAY);
  assert.equal(alarmStateOf(10205), ALARM_STATES.ARMED_AWAY);
  assert.equal(alarmStateOf(10203), ALARM_STATES.ARMED_HOME);
  assert.equal(alarmStateOf(10230), ALARM_STATES.ARMED_HOME);
  assert.equal(alarmStateOf(10218), ALARM_STATES.ARMED_NIGHT);
  // STAY_INSTANT is the night mode on many panels (total-connect-client #240).
  assert.equal(alarmStateOf(10209), ALARM_STATES.ARMED_NIGHT);
  assert.equal(alarmStateOf(10223), ALARM_STATES.ARMED_CUSTOM_BYPASS);
  assert.equal(alarmStateOf(10307), ALARM_STATES.ARMING);
  assert.equal(alarmStateOf(10308), ALARM_STATES.DISARMING);
  assert.equal(alarmStateOf(10207), ALARM_STATES.TRIGGERED);
  assert.equal(alarmStateOf(10212), ALARM_STATES.TRIGGERED);
  assert.equal(alarmStateOf(10215), ALARM_STATES.TRIGGERED);
  assert.equal(alarmStateOf(12345), ALARM_STATES.UNKNOWN);
});

test('a triggered alarm tells what set it off', () => {
  assert.equal(alarmTypeOf(10207), 'burglary');
  assert.equal(alarmTypeOf(10212), 'fire');
  assert.equal(alarmTypeOf(10213), 'carbon_monoxide');
  assert.equal(alarmTypeOf(10200), null);
});

test('the zone kind follows the zone type', () => {
  assert.equal(zoneKindOf({ typeId: 1, canBeBypassed: true }), ZONE_KINDS.OPENING);
  assert.equal(zoneKindOf({ typeId: 3, canBeBypassed: true }), ZONE_KINDS.OPENING);
  assert.equal(zoneKindOf({ typeId: 4, canBeBypassed: true }), ZONE_KINDS.MOTION);
  assert.equal(zoneKindOf({ typeId: 9, canBeBypassed: false }), ZONE_KINDS.SMOKE);
  assert.equal(zoneKindOf({ typeId: 16, canBeBypassed: false }), ZONE_KINDS.SMOKE);
  assert.equal(zoneKindOf({ typeId: 14, canBeBypassed: false }), ZONE_KINDS.CARBON_MONOXIDE);
  assert.equal(zoneKindOf({ typeId: 12, canBeBypassed: true }), ZONE_KINDS.MONITOR);
  assert.equal(zoneKindOf({ typeId: 21, canBeBypassed: false }), ZONE_KINDS.BUTTON);
  // A security zone that cannot be bypassed is a keypad button.
  assert.equal(zoneKindOf({ typeId: 3, canBeBypassed: false }), ZONE_KINDS.BUTTON);
  // Unknown types: a door/window contact, like Home Assistant.
  assert.equal(zoneKindOf({ typeId: 77, canBeBypassed: true }), ZONE_KINDS.OPENING);
  assert.equal(zoneKindOf({ typeId: null, canBeBypassed: null }), ZONE_KINDS.OPENING);
});

test('the zone status flags are decoded', () => {
  assert.deepEqual(zoneFlagsOf(0), {
    bypassed: false,
    faulted: false,
    triggered: false,
    tampered: false,
    lowBattery: false,
    communicationFailure: false,
  });
  const flags = zoneFlagsOf(1 + 2 + 64 + 256);
  assert.equal(flags.bypassed, true);
  assert.equal(flags.faulted, true);
  assert.equal(flags.lowBattery, true);
  assert.equal(flags.triggered, true);
  assert.equal(zoneFlagsOf(8).tampered, true, 'trouble is a tamper');
  assert.equal(zoneFlagsOf(16).tampered, true);
  assert.equal(zoneFlagsOf(32).communicationFailure, true);
});
