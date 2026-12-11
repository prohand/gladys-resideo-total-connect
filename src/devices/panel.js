// -----------------------------------------------------------------------------
// Device type: ALARM PANEL — one per Total Connect location.
//
// Gladys has no "alarm panel" category: the panel is published as
//   - `mode`: a text/select feature, the arming mode the user picks
//     (disarmed, armed away, armed home, armed night) — the arm/disarm command;
//   - `status`: a read-only text, the full state (arming, triggered...);
//   - `alarm`: the siren is sounding (read-only binary);
//   - `low-battery` and `tamper`: the panel troubles.
// The AC power loss shows in the dashboard widget and the `trouble_detected`
// scene trigger: no Gladys category carries it.
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { ALARM_STATES } from '../totalconnect/model.js';

export const PANEL_TYPE = 'location';

// Feature keys: part of the external ids, never rename one.
export const PANEL_FEATURES = {
  MODE: 'mode',
  STATUS: 'status',
  ALARM: 'alarm',
  LOW_BATTERY: 'low-battery',
  TAMPER: 'tamper',
};

// The modes of the `mode` select, in display order.
export const MODE_OPTIONS = [
  { value: ALARM_STATES.DISARMED, label: 'Disarmed' },
  { value: ALARM_STATES.ARMED_AWAY, label: 'Armed away' },
  { value: ALARM_STATES.ARMED_HOME, label: 'Armed home' },
  { value: ALARM_STATES.ARMED_NIGHT, label: 'Armed night' },
];

export function panelIds(gladys, location) {
  return gladys.externalIds(PANEL_TYPE, String(location.id));
}

const binarySensor = (name, externalId, category) => ({
  name,
  external_id: externalId,
  category,
  type: DEVICE_FEATURE_TYPES.SENSOR.BINARY,
  min: 0,
  max: 1,
  read_only: true,
  has_feedback: false,
  keep_history: true,
});

export function buildPanelDevice(gladys, location) {
  const ids = panelIds(gladys, location);
  return {
    name: `${location.name} alarm`,
    external_id: ids.device,
    features: [
      {
        name: 'Arming mode',
        external_id: ids.feature(PANEL_FEATURES.MODE),
        category: DEVICE_FEATURE_CATEGORIES.TEXT,
        type: DEVICE_FEATURE_TYPES.TEXT.SELECT,
        min: 0,
        max: 0,
        read_only: false,
        // The new mode is published once the panel reports it.
        has_feedback: true,
        keep_history: false,
        supported_options: MODE_OPTIONS.map((option, index) => ({ ...option, sort_order: index })),
      },
      {
        name: 'Status',
        external_id: ids.feature(PANEL_FEATURES.STATUS),
        category: DEVICE_FEATURE_CATEGORIES.TEXT,
        type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
        min: 0,
        max: 0,
        read_only: true,
        has_feedback: false,
        keep_history: false,
      },
      {
        ...binarySensor(
          'Alarm',
          ids.feature(PANEL_FEATURES.ALARM),
          DEVICE_FEATURE_CATEGORIES.SIREN,
        ),
        type: DEVICE_FEATURE_TYPES.SIREN.BINARY,
      },
      {
        ...binarySensor(
          'Low battery',
          ids.feature(PANEL_FEATURES.LOW_BATTERY),
          DEVICE_FEATURE_CATEGORIES.BATTERY_LOW,
        ),
        type: DEVICE_FEATURE_TYPES.BATTERY_LOW.BINARY,
      },
      {
        ...binarySensor(
          'Tamper',
          ids.feature(PANEL_FEATURES.TAMPER),
          DEVICE_FEATURE_CATEGORIES.TAMPER,
        ),
        type: DEVICE_FEATURE_TYPES.TAMPER.BINARY,
      },
    ],
  };
}

/** States of a panel, in the publishStates format. */
export function panelStates(gladys, location) {
  const ids = panelIds(gladys, location);
  const states = [];
  // The select only shows a mode a user can pick: while arming, disarming or
  // triggered, it keeps the last one and the status tells the rest.
  if (MODE_OPTIONS.some((option) => option.value === location.state)) {
    states.push({
      device_feature_external_id: ids.feature(PANEL_FEATURES.MODE),
      text: location.state,
    });
  }
  states.push(
    { device_feature_external_id: ids.feature(PANEL_FEATURES.STATUS), text: location.state },
    {
      device_feature_external_id: ids.feature(PANEL_FEATURES.ALARM),
      state: location.state === ALARM_STATES.TRIGGERED ? 1 : 0,
    },
    {
      device_feature_external_id: ids.feature(PANEL_FEATURES.LOW_BATTERY),
      state: location.lowBattery ? 1 : 0,
    },
    {
      device_feature_external_id: ids.feature(PANEL_FEATURES.TAMPER),
      state: location.tampered ? 1 : 0,
    },
  );
  return states;
}
