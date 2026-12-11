// -----------------------------------------------------------------------------
// A Total Connect account, read as plain snapshots.
//
// The location metadata (partitions, zone types) is loaded once; each refresh
// then reads the full status of every location (one request per location) and
// returns a snapshot the rest of the integration works on:
//
//   [{ id, name, securityDeviceId, partitionIds,
//      armingState, state, alarmType, acLoss, lowBattery, tampered,
//      zones: [{ id, name, typeId, kind, canBeBypassed, partitionId,
//                bypassed, faulted, triggered, tampered, lowBattery,
//                communicationFailure }] }]
// -----------------------------------------------------------------------------

import { alarmStateOf, alarmTypeOf, zoneFlagsOf, zoneKindOf } from './model.js';

// The partition every panel has, when the configuration cannot be read.
const DEFAULT_PARTITIONS = [1];

export class TotalConnectAccount {
  /** @param {import('./client.js').TotalConnectClient} client */
  constructor(client) {
    this.client = client;
    this.metadata = null;
  }

  /** Forget the metadata: the next snapshot reloads the locations and zones. */
  reload() {
    this.metadata = null;
  }

  async #loadMetadata() {
    const locations = await this.client.getLocations();
    const metadata = [];
    for (const location of locations) {
      if (!location.securityDeviceId) {
        // A location without a security panel (cameras only...).
        continue;
      }
      const partitions = await this.client.getPartitions(location);
      const zones = await this.client.getZones(location);
      metadata.push({
        ...location,
        partitionIds: partitions.length
          ? partitions.map((partition) => partition.id)
          : DEFAULT_PARTITIONS,
        zoneDetails: new Map(zones.map((zone) => [zone.id, zone])),
      });
    }
    this.metadata = metadata;
  }

  /** Read the current state of every location. */
  async snapshot() {
    if (!this.metadata) {
      await this.#loadMetadata();
    }
    const snapshot = [];
    for (const location of this.metadata) {
      const status = await this.client.getFullStatus(location);
      const zones = status.zones.length ? status.zones : [...location.zoneDetails.values()];
      snapshot.push({
        id: location.id,
        name: location.name,
        securityDeviceId: location.securityDeviceId,
        partitionIds: location.partitionIds,
        armingState: status.armingState,
        state: alarmStateOf(status.armingState),
        alarmType: alarmTypeOf(status.armingState),
        acLoss: status.acLoss,
        lowBattery: status.lowBattery,
        tampered: status.tampered,
        zones: zones.map((zone) => {
          const details = location.zoneDetails.get(zone.id) ?? {};
          const merged = {
            ...zone,
            name: details.name ?? zone.name,
            typeId: zone.typeId ?? details.typeId ?? null,
            canBeBypassed: zone.canBeBypassed ?? details.canBeBypassed ?? null,
            partitionId: zone.partitionId ?? details.partitionId ?? null,
          };
          return {
            id: merged.id,
            name: merged.name,
            typeId: merged.typeId,
            kind: zoneKindOf(merged),
            canBeBypassed: merged.canBeBypassed,
            partitionId: merged.partitionId,
            ...zoneFlagsOf(merged.status),
          };
        }),
      });
    }
    return snapshot;
  }
}
