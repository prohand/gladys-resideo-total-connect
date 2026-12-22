# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-12-11

### Added

- First version of the Resideo Total Connect integration, created from the Gladys JavaScript template.
- Total Connect 2.0 cloud connection (username, password, optional panel user code), with a "Test the connection" button. A refused login stops the retries until the credentials change, so the account cannot get locked.
- One alarm panel per location: arming mode select (disarmed, armed away, armed home, armed night), full status, alarm sounding, panel low battery and tamper.
- One device per zone: door/window, motion, smoke, carbon monoxide or monitor sensor depending on the zone type, plus tamper and low battery.
- Scene triggers: alarm triggered, arming state changed, trouble detected (mains power lost, low battery, tamper, sensor out of reach), Total Connect unreachable.
- Scene actions: arm (away, home, night, instant), disarm, bypass a zone, clear the bypasses, read the alarm status.
- "Total Connect alarm" dashboard widget: arming state, panel troubles, zones to check, arming buttons, and a Disarm button enabled per widget.
- Documentation in English, French, German and Spanish, and a cover image.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1).
- The manifest declares the `cloud` transport only: Total Connect has no local API.

### Removed

- The demo devices of the template (switch, light, plug, motion sensor, camera, weather station) and the Open-Meteo example.

[Unreleased]: https://github.com/prohand/gladys-resideo-total-connect/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-resideo-total-connect/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-resideo-total-connect/releases/tag/v1.1.0
