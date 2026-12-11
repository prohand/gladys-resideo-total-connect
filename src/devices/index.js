// -----------------------------------------------------------------------------
// Device registry: the Gladys devices of a Total Connect snapshot.
//
//   - one alarm panel per location (src/devices/panel.js), external id
//     `location:<LocationID>`;
//   - one device per zone (src/devices/zone.js), external id
//     `zone:<LocationID>-<ZoneID>`.
//
// Both ids come from Total Connect itself, never from a label: renaming a zone
// in the Total Connect app keeps its Gladys device and history.
// -----------------------------------------------------------------------------

import { buildPanelDevice, panelStates, PANEL_TYPE } from './panel.js';
import { buildZoneDevice, zoneStates, ZONE_TYPE } from './zone.js';

/** Discovery payload: every panel and every zone of the snapshot. */
export function buildDevices(gladys, locations) {
  return locations.flatMap((location) => [
    buildPanelDevice(gladys, location),
    ...location.zones.map((zone) => buildZoneDevice(gladys, location, zone)),
  ]);
}

/** Every state of the snapshot, in the publishStates format. */
export function buildStates(gladys, locations) {
  return locations.flatMap((location) => [
    ...panelStates(gladys, location),
    ...location.zones.flatMap((zone) => zoneStates(gladys, location, zone)),
  ]);
}

/**
 * What the discovery payload depends on: a change (new zone, zone type or
 * name changed) means the devices must be published again.
 */
export function devicesSignature(locations) {
  return JSON.stringify(
    locations.map((location) => [
      location.id,
      location.name,
      location.zones.map((zone) => [zone.id, zone.name, zone.kind]),
    ]),
  );
}

/**
 * Find what a device or feature external id points at in the snapshot:
 * `{ location, zone? }`, or null when it is not (or no longer) there.
 */
export function resolveExternalId(gladys, locations, externalId) {
  const prefix = gladys.externalId('');
  if (typeof externalId !== 'string' || !externalId.startsWith(prefix)) {
    return null;
  }
  const [type, platformId, featureKey = null] = externalId.slice(prefix.length).split(':');
  if (type === PANEL_TYPE) {
    const location = locations.find((candidate) => String(candidate.id) === platformId);
    return location ? { location, zone: null, featureKey } : null;
  }
  if (type === ZONE_TYPE) {
    const separator = (platformId ?? '').lastIndexOf('-');
    if (separator < 1) {
      return null;
    }
    const locationId = platformId.slice(0, separator);
    const zoneId = platformId.slice(separator + 1);
    const location = locations.find((candidate) => String(candidate.id) === locationId);
    const zone = location?.zones.find((candidate) => String(candidate.id) === zoneId);
    return zone ? { location, zone, featureKey } : null;
  }
  return null;
}
