# Resideo Total Connect

Control your Resideo / Honeywell alarm through Total Connect 2.0 from Gladys: arm, disarm, see the state of the panel and of every zone (doors, windows, motion, smoke...), and react to alarms in your scenes.

The integration uses the Total Connect cloud, the same one as the official app: the panel has no local API. It works with the panels supported by Total Connect 2.0 (Lynx Touch, Lyric, ProA7, Vista...).

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **Resideo Total Connect** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

Open the **Configuration** tab of the integration:

- **Username** and **Password**: those of the Total Connect 2.0 app. Creating a dedicated user for Gladys in the app is best.
- **Panel user code**: the code you type on the keypad (digits only), used to arm, disarm and bypass zones. Leave it empty if your account arms without a code.
- **Refresh interval**: how often the panel is read, 30 seconds by default (15 s to 1 hour).

Save, then click **Test the connection**: the integration lists the locations and zones it found. If the username or password is refused, the integration stops trying (to avoid locking your account) until you save new credentials.

To see doors opening and motion in real time, the **sensor events** must be enabled on your Total Connect account (ask your security dealer). Without them, Total Connect only reports a zone when it sets the alarm off.

## Devices

Open the **Discovery** tab and add the devices:

- **one alarm panel per location**, with:
  - **Arming mode**: a list to pick _Disarmed_, _Armed away_, _Armed home_ or _Armed night_ — this is how you arm and disarm from the dashboard;
  - **Status**: the full state (`disarmed`, `armed_away`, `armed_home`, `armed_night`, `armed_custom_bypass`, `arming`, `disarming`, `triggered`);
  - **Alarm**: 1 when the alarm is going off;
  - **Low battery** and **Tamper** of the panel;
- **one device per zone**, with its sensor (_Open_ for a door or window, _Motion_, _Smoke_, _Carbon monoxide_, _Problem detected_ for a flood or temperature monitor), its **Tamper** and its **Low battery**. A keyfob or panic button only has the last two.

## Scenes and dashboards

### Scene triggers

- **Alarm triggered**: the panel went into alarm. Filter by panel and by type (intrusion, fire, carbon monoxide). Variables: `alarm_type`, `location`, `zones` (the zones in alarm).
- **Arming state changed**: the panel was armed or disarmed. Filter by panel and by new state. Variables: `state`, `previous_state`, `location`.
- **Trouble detected**: mains power lost, low battery, tamper or a sensor out of reach, on the panel or a zone. Filter by device and by problem. Variables: `problem`, `name`.
- **Total Connect unreachable**: Gladys lost the connection to Total Connect or to the panel. Variable: `reason`.

### Scene actions

- **Arm the alarm**: choose the panel and the mode (away, home, night, away instant, home instant). Output: `previous_state`.
- **Disarm the alarm**: output `previous_state`.
- **Bypass a zone**: ignore a zone (an open window...) until the next disarm. Output: `zone`.
- **Clear the bypasses**: put every bypassed zone back in service. Output: `cleared_zones`.
- **Read the alarm status**: the last known state, to use in the next actions: `state`, `triggered`, `open_zones`, `bypassed_zones`, `ac_power_lost`, `low_battery`.

### Dashboard widget

The **Total Connect alarm** widget shows the arming state, the panel troubles (mains power, battery, tamper), the number of open and bypassed zones, the zones that need attention first, and buttons to arm away, home or night. The **Disarm** button only shows when you enable it in the widget settings: anyone who sees the dashboard could use it.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-resideo-total-connect/issues).
