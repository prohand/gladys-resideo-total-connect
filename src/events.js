// -----------------------------------------------------------------------------
// Scene triggers (manifest `scene_triggers`), fired with publishSceneEvent.
//
// Each refresh is compared with the previous one, and only a TRANSITION fires
// an event: the alarm going off, the arming state changing, a trouble
// appearing, the connection to Total Connect being lost. The states themselves
// are device features (src/devices/): they already drive the standard "device
// state" triggers of Gladys.
//
// `data` only carries keys the manifest declares (`fields` to filter,
// `variables` for the scene); `device` is the external id of the device a
// `"source": "devices"` filter stores.
// -----------------------------------------------------------------------------

import { ALARM_STATES } from './totalconnect/model.js';
import { panelIds } from './devices/panel.js';
import { zoneIds } from './devices/zone.js';

// Keys are forever: scenes store them.
export const SCENE_TRIGGERS = {
  ALARM_TRIGGERED: 'alarm_triggered',
  ARMING_STATE_CHANGED: 'arming_state_changed',
  TROUBLE_DETECTED: 'trouble_detected',
  CONNECTION_LOST: 'connection_lost',
};

// Every trigger the integration fires: each one is declared in the manifest.
export const SCENE_TRIGGER_KEYS = Object.values(SCENE_TRIGGERS);

// Problems the `trouble_detected` trigger reports (its `problem` filter).
export const TROUBLES = {
  AC_LOSS: 'ac_loss',
  LOW_BATTERY: 'low_battery',
  TAMPER: 'tamper',
  COMMUNICATION_FAILURE: 'communication_failure',
};

const MAX_TEXT = 1000;
const PANEL_TROUBLES = [
  ['acLoss', TROUBLES.AC_LOSS],
  ['lowBattery', TROUBLES.LOW_BATTERY],
  ['tampered', TROUBLES.TAMPER],
];
const ZONE_TROUBLES = [
  ['lowBattery', TROUBLES.LOW_BATTERY],
  ['tampered', TROUBLES.TAMPER],
  ['communicationFailure', TROUBLES.COMMUNICATION_FAILURE],
];

/**
 * Scene events between two snapshots: `[{ key, data }]`. Nothing on the first
 * snapshot — a trouble already there at startup is not news.
 */
export function diffEvents(gladys, previous, current) {
  if (!previous) {
    return [];
  }
  const events = [];
  for (const location of current) {
    const before = previous.find((candidate) => candidate.id === location.id);
    if (!before) {
      continue;
    }
    const device = panelIds(gladys, location).device;

    const triggered = location.state === ALARM_STATES.TRIGGERED;
    if (
      triggered &&
      (before.state !== ALARM_STATES.TRIGGERED || before.alarmType !== location.alarmType)
    ) {
      const zones = location.zones
        .filter((zone) => zone.triggered)
        .map((zone) => zone.name)
        .join(', ');
      events.push({
        key: SCENE_TRIGGERS.ALARM_TRIGGERED,
        data: {
          device,
          alarm_type: location.alarmType,
          location: location.name,
          zones: zones.slice(0, MAX_TEXT),
        },
      });
    }

    if (location.state !== before.state && location.state !== ALARM_STATES.UNKNOWN) {
      events.push({
        key: SCENE_TRIGGERS.ARMING_STATE_CHANGED,
        data: {
          device,
          state: location.state,
          previous_state: before.state,
          location: location.name,
        },
      });
    }

    for (const [flag, problem] of PANEL_TROUBLES) {
      if (location[flag] && !before[flag]) {
        events.push({
          key: SCENE_TRIGGERS.TROUBLE_DETECTED,
          data: { device, problem, name: location.name },
        });
      }
    }

    for (const zone of location.zones) {
      const zoneBefore = before.zones.find((candidate) => candidate.id === zone.id);
      if (!zoneBefore) {
        continue;
      }
      for (const [flag, problem] of ZONE_TROUBLES) {
        if (zone[flag] && !zoneBefore[flag]) {
          events.push({
            key: SCENE_TRIGGERS.TROUBLE_DETECTED,
            data: { device: zoneIds(gladys, location, zone).device, problem, name: zone.name },
          });
        }
      }
    }
  }
  return events;
}

/** The `connection_lost` event, with the reason as a scene variable. */
export function connectionLostEvent(reason) {
  return {
    key: SCENE_TRIGGERS.CONNECTION_LOST,
    data: { reason: String(reason ?? '').slice(0, MAX_TEXT) },
  };
}
