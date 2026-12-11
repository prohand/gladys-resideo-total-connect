# Resideo Total Connect

Resideo Total Connect 2.0 alarms: arm, disarm, zone sensors, status

_Alarmes Resideo Total Connect 2.0 pour Gladys Assistant : armement, désarmement, capteurs de zone, état._

Connects to the Total Connect 2.0 cloud (the panels have no local API) and publishes one alarm panel per location and one device per zone, with scene triggers, scene actions and a dashboard widget. The protocol follows the [`total-connect-client`](https://github.com/craigjmidwinter/total-connect-client) library behind the [Home Assistant integration](https://www.home-assistant.io/integrations/totalconnect/).

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: first version, being tested. Follow the progress in the [issues](https://github.com/prohand/gladys-resideo-total-connect/issues).

## Install

From Gladys: **Integrations** → external integrations store → **Resideo Total Connect** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```
index.js                 SDK wiring
src/service.js           refresh loop, publication, commands
src/totalconnect/        Total Connect cloud client, account snapshot, vocabulary
src/devices/             panel and zone devices
src/events.js            scene triggers
src/scenes.js            scene actions
src/widgets.js           dashboard widget
```

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-resideo-total-connect · Open in a codespace: https://codespaces.new/prohand/gladys-resideo-total-connect

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-resideo-total-connect:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
