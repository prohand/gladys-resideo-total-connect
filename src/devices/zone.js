// -----------------------------------------------------------------------------
// Device type: ZONE — one per sensor of a Total Connect panel.
//
// The main feature follows what the zone senses (door/window contact, motion,
// smoke, carbon monoxide, monitor): 1 when the zone is open or in alarm. A
// keyfob or panic button reports no state, like in Home Assistant: it only
// carries its tamper and low battery features.
//
// The zone "open" state needs the sensor events of the account: without them,
// Total Connect only reports a zone when it sets the alarm off.
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { ZONE_KINDS } from '../totalconnect/model.js';

export const ZONE_TYPE = 'zone';

// Feature keys: part of the external ids, never rename one. The main feature
// key carries the kind, so a zone whose type changes gets a new feature
// instead of a history mixing two meanings.
export const ZONE_FEATURES = {
  LOW_BATTERY: 'low-battery',
  TAMPER: 'tamper',
};

const MAIN_FEATURES = {
  [ZONE_KINDS.OPENING]: {
    key: 'opening',
    name: 'Open',
    category: DEVICE_FEATURE_CATEGORIES.OPENING_SENSOR,
  },
  [ZONE_KINDS.MOTION]: {
    key: 'motion',
    name: 'Motion',
    category: DEVICE_FEATURE_CATEGORIES.MOTION_SENSOR,
  },
  [ZONE_KINDS.SMOKE]: {
    key: 'smoke',
    name: 'Smoke',
    category: DEVICE_FEATURE_CATEGORIES.SMOKE_SENSOR,
  },
  [ZONE_KINDS.CARBON_MONOXIDE]: {
    key: 'carbon-monoxide',
    name: 'Carbon monoxide',
    category: DEVICE_FEATURE_CATEGORIES.CO_SENSOR,
  },
  // Monitor zones watch a flood or a freezing temperature.
  [ZONE_KINDS.MONITOR]: {
    key: 'monitor',
    name: 'Problem detected',
    category: DEVICE_FEATURE_CATEGORIES.LEAK_SENSOR,
  },
};

/** The main feature of a zone kind, or undefined for a button. */
export function mainFeatureOf(kind) {
  return MAIN_FEATURES[kind];
}

export function zoneIds(gladys, location, zone) {
  return gladys.externalIds(ZONE_TYPE, `${location.id}-${zone.id}`);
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

export function buildZoneDevice(gladys, location, zone) {
  const ids = zoneIds(gladys, location, zone);
  const main = mainFeatureOf(zone.kind);
  const features = [];
  if (main) {
    features.push(binarySensor(main.name, ids.feature(main.key), main.category));
  }
  features.push(
    {
      ...binarySensor(
        'Tamper',
        ids.feature(ZONE_FEATURES.TAMPER),
        DEVICE_FEATURE_CATEGORIES.TAMPER,
      ),
      type: DEVICE_FEATURE_TYPES.TAMPER.BINARY,
    },
    {
      ...binarySensor(
        'Low battery',
        ids.feature(ZONE_FEATURES.LOW_BATTERY),
        DEVICE_FEATURE_CATEGORIES.BATTERY_LOW,
      ),
      type: DEVICE_FEATURE_TYPES.BATTERY_LOW.BINARY,
    },
  );
  return { name: zone.name, external_id: ids.device, features };
}

/** States of a zone, in the publishStates format. */
export function zoneStates(gladys, location, zone) {
  const ids = zoneIds(gladys, location, zone);
  const main = mainFeatureOf(zone.kind);
  const states = [];
  if (main) {
    states.push({
      device_feature_external_id: ids.feature(main.key),
      state: zone.faulted || zone.triggered ? 1 : 0,
    });
  }
  states.push(
    { device_feature_external_id: ids.feature(ZONE_FEATURES.TAMPER), state: zone.tampered ? 1 : 0 },
    {
      device_feature_external_id: ids.feature(ZONE_FEATURES.LOW_BATTERY),
      state: zone.lowBattery ? 1 : 0,
    },
  );
  return states;
}
