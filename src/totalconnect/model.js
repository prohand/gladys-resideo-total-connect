// -----------------------------------------------------------------------------
// Total Connect vocabulary: arming states, arm types, zone status flags and
// zone types, read the way the Home Assistant integration reads them.
// -----------------------------------------------------------------------------

// Arm types of the arm command.
export const ARM_TYPES = {
  AWAY: 0,
  STAY: 1,
  STAY_INSTANT: 2,
  AWAY_INSTANT: 3,
  STAY_NIGHT: 4,
};

// Normalized alarm states published by the integration (the Home Assistant
// alarm panel states). Stored by the users' scenes: never rename one.
export const ALARM_STATES = {
  DISARMED: 'disarmed',
  ARMED_AWAY: 'armed_away',
  ARMED_HOME: 'armed_home',
  ARMED_NIGHT: 'armed_night',
  ARMED_CUSTOM_BYPASS: 'armed_custom_bypass',
  ARMING: 'arming',
  DISARMING: 'disarming',
  TRIGGERED: 'triggered',
  UNKNOWN: 'unknown',
};

// What set the alarm off.
export const ALARM_TYPES = {
  BURGLARY: 'burglary',
  FIRE: 'fire',
  CARBON_MONOXIDE: 'carbon_monoxide',
};

// Arming modes a user can ask for, and the arm type each one sends. `disarmed`
// is the disarm command.
export const ARM_MODES = {
  armed_away: ARM_TYPES.AWAY,
  armed_home: ARM_TYPES.STAY,
  armed_night: ARM_TYPES.STAY_NIGHT,
  armed_away_instant: ARM_TYPES.AWAY_INSTANT,
  armed_home_instant: ARM_TYPES.STAY_INSTANT,
};

// Raw arming states of the API (ArmingState enum of total-connect-client).
const DISARMED = [10200, 10211, 10214];
const ARMED_AWAY = [10201, 10202, 10205, 10206];
// Night first: STAY_INSTANT (10209, 10210) is the night mode on many panels.
const ARMED_NIGHT = [10218, 10219, 10220, 10221, 10209, 10210];
const ARMED_HOME = [10203, 10204, 10226, 10230, 10231, 10232, 10233];
const ARMED_CUSTOM_BYPASS = [10223];
const ARMING = [10307];
const DISARMING = [10308];
const ALARMING_BURGLARY = [10207];
const ALARMING_FIRE = [10212];
const ALARMING_CARBON_MONOXIDE = [10213, 10215];

/** Normalized alarm state of a raw arming state. */
export function alarmStateOf(armingState) {
  const code = Number(armingState);
  if (DISARMED.includes(code)) return ALARM_STATES.DISARMED;
  if (ARMED_NIGHT.includes(code)) return ALARM_STATES.ARMED_NIGHT;
  if (ARMED_HOME.includes(code)) return ALARM_STATES.ARMED_HOME;
  if (ARMED_AWAY.includes(code)) return ALARM_STATES.ARMED_AWAY;
  if (ARMED_CUSTOM_BYPASS.includes(code)) return ALARM_STATES.ARMED_CUSTOM_BYPASS;
  if (ARMING.includes(code)) return ALARM_STATES.ARMING;
  if (DISARMING.includes(code)) return ALARM_STATES.DISARMING;
  if (alarmTypeOf(code)) return ALARM_STATES.TRIGGERED;
  return ALARM_STATES.UNKNOWN;
}

/** What set the alarm off, or null when it is not triggered. */
export function alarmTypeOf(armingState) {
  const code = Number(armingState);
  if (ALARMING_BURGLARY.includes(code)) return ALARM_TYPES.BURGLARY;
  if (ALARMING_FIRE.includes(code)) return ALARM_TYPES.FIRE;
  if (ALARMING_CARBON_MONOXIDE.includes(code)) return ALARM_TYPES.CARBON_MONOXIDE;
  return null;
}

/** True for every armed state (whatever the mode). */
export function isArmed(state) {
  return state.startsWith('armed_');
}

// Zone status bit flags.
export const ZONE_STATUS = {
  BYPASSED: 1,
  FAULT: 2, // open / motion / smoke... (needs sensor events enabled on the account)
  TROUBLE: 8, // also reported on a tamper
  TAMPER: 16,
  COMMUNICATION_FAILURE: 32,
  LOW_BATTERY: 64,
  TRIGGERED: 256,
};

// Zone types (Honeywell / Resideo programming guides).
export const ZONE_TYPES = {
  SECURITY: 0,
  ENTRY_EXIT1: 1,
  ENTRY_EXIT2: 2,
  PERIMETER: 3,
  INTERIOR_FOLLOWER: 4,
  TROUBLE_ALARM: 5,
  SILENT_24HR: 6,
  AUDIBLE_24HR: 7,
  AUX_24HR: 8,
  FIRE_SMOKE: 9,
  INTERIOR_DELAY: 10,
  MONITOR: 12,
  CARBON_MONOXIDE: 14,
  PROA7_MEDICAL: 15,
  FIRE_W_VERIFICATION: 16,
  RF_ARM_STAY: 20,
  RF_ARM_AWAY: 21,
  RF_DISARM: 22,
  LYRIC_LOCAL_ALARM: 89,
  PROA7_GARAGE_MONITOR: 53,
};

// What a zone senses: drives the category of its main feature.
export const ZONE_KINDS = {
  OPENING: 'opening',
  MOTION: 'motion',
  SMOKE: 'smoke',
  CARBON_MONOXIDE: 'carbon-monoxide',
  MONITOR: 'monitor',
  BUTTON: 'button', // keyfob, panic or medical button: no state to report
};

const SECURITY_TYPES = [
  ZONE_TYPES.SECURITY,
  ZONE_TYPES.ENTRY_EXIT1,
  ZONE_TYPES.ENTRY_EXIT2,
  ZONE_TYPES.PERIMETER,
  ZONE_TYPES.INTERIOR_FOLLOWER,
  ZONE_TYPES.TROUBLE_ALARM,
  ZONE_TYPES.SILENT_24HR,
  ZONE_TYPES.AUDIBLE_24HR,
  ZONE_TYPES.INTERIOR_DELAY,
  ZONE_TYPES.LYRIC_LOCAL_ALARM,
  ZONE_TYPES.PROA7_GARAGE_MONITOR,
];
const BUTTON_TYPES = [
  ZONE_TYPES.PROA7_MEDICAL,
  ZONE_TYPES.AUDIBLE_24HR,
  ZONE_TYPES.SILENT_24HR,
  ZONE_TYPES.RF_ARM_STAY,
  ZONE_TYPES.RF_ARM_AWAY,
  ZONE_TYPES.RF_DISARM,
];

/** What a zone senses, from its type (same rules as Home Assistant). */
export function zoneKindOf({ typeId, canBeBypassed }) {
  const type = typeId === null || typeId === undefined ? null : Number(typeId);
  // A security zone that cannot be bypassed is a button on a keypad.
  if ((SECURITY_TYPES.includes(type) && canBeBypassed === false) || BUTTON_TYPES.includes(type)) {
    return ZONE_KINDS.BUTTON;
  }
  if (type === ZONE_TYPES.INTERIOR_FOLLOWER) return ZONE_KINDS.MOTION;
  if (type === ZONE_TYPES.FIRE_SMOKE || type === ZONE_TYPES.FIRE_W_VERIFICATION) {
    return ZONE_KINDS.SMOKE;
  }
  if (type === ZONE_TYPES.CARBON_MONOXIDE) return ZONE_KINDS.CARBON_MONOXIDE;
  if (type === ZONE_TYPES.MONITOR) return ZONE_KINDS.MONITOR;
  // Security zones, and the types nobody documented: a door/window contact.
  return ZONE_KINDS.OPENING;
}

/** Decode the status flags of a zone. */
export function zoneFlagsOf(status) {
  const flags = Number(status) || 0;
  const has = (flag) => (flags & flag) !== 0;
  return {
    bypassed: has(ZONE_STATUS.BYPASSED),
    faulted: has(ZONE_STATUS.FAULT),
    triggered: has(ZONE_STATUS.TRIGGERED),
    tampered: has(ZONE_STATUS.TAMPER) || has(ZONE_STATUS.TROUBLE),
    lowBattery: has(ZONE_STATUS.LOW_BATTERY),
    communicationFailure: has(ZONE_STATUS.COMMUNICATION_FAILURE),
  };
}
