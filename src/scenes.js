// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`), registered by index.js with
// `gladys.onSceneAction(key, ...)`.
//
//   - `arm`: arm a location in a mode (away, home, night, instant variants);
//   - `disarm`: disarm a location;
//   - `bypass_zone`: bypass a zone until the next disarm;
//   - `clear_bypass`: clear every bypass of a location;
//   - `get_status`: the last known state of a location, as outputs.
//
// `fields` arrive RESOLVED by the core (a `"source": "devices"` field is the
// chosen device external_id: a panel or one of its zones both point at the
// location). Throwing fails this action only; the scene goes on. No action
// fires a scene event itself: the next refresh reports the new state.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { ALARM_STATES } from './totalconnect/model.js';

const logger = createLogger({ name: 'scenes' });

// Values of the `mode` field of the `arm` action -> arming mode.
export const ARM_ACTION_MODES = {
  away: 'armed_away',
  home: 'armed_home',
  night: 'armed_night',
  away_instant: 'armed_away_instant',
  home_instant: 'armed_home_instant',
};

/** Scene action handlers, keyed like the manifest. */
export function createSceneActions(service) {
  return {
    async arm(fields) {
      const mode = ARM_ACTION_MODES[fields.mode ?? 'away'];
      if (!mode) {
        throw new Error(`Unknown arming mode: ${fields.mode}`);
      }
      logger.info(`Scene action arm (${fields.mode ?? 'away'}) <- ${fields.device}`);
      const { previousState } = await service.setMode(fields.device, mode);
      return { previous_state: previousState };
    },

    async disarm(fields) {
      logger.info(`Scene action disarm <- ${fields.device}`);
      const { previousState } = await service.setMode(fields.device, ALARM_STATES.DISARMED);
      return { previous_state: previousState };
    },

    async bypass_zone(fields) {
      logger.info(`Scene action bypass_zone <- ${fields.device}`);
      const zone = await service.bypassZone(fields.device);
      return { zone: zone.name };
    },

    async clear_bypass(fields) {
      logger.info(`Scene action clear_bypass <- ${fields.device}`);
      return { cleared_zones: await service.clearBypass(fields.device) };
    },

    async get_status(fields) {
      const { location } = service.target(fields.device);
      return {
        state: location.state,
        triggered: location.state === ALARM_STATES.TRIGGERED,
        open_zones: location.zones.filter((zone) => zone.faulted || zone.triggered).length,
        bypassed_zones: location.zones.filter((zone) => zone.bypassed).length,
        ac_power_lost: location.acLoss,
        low_battery: location.lowBattery,
      };
    },
  };
}
