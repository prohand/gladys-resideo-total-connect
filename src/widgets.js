// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`): the alarm panel of a location.
//
//   - two tiles: open zones, bypassed zones;
//   - a status list: arming state, mains power, battery, tamper, connection;
//   - the zones that need attention first (alarm, tamper, open, bypassed...);
//   - buttons: arm away / home / night, and disarm when the widget settings
//     allow it (a dashboard can hang on a wall: disarming from it is opt-in,
//     and checked again when the tap reaches the integration).
//
// The content is computed from the last refresh (the integration's own timer):
// the service nudges the widget when something changed.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { ALARM_STATES, ZONE_KINDS } from './totalconnect/model.js';
import { panelIds } from './devices/panel.js';
import { resolveExternalId } from './devices/index.js';
import { MESSAGES } from './service.js';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const ALARM_PANEL_WIDGET = 'alarm_panel';
export const WIDGET_KEYS = [ALARM_PANEL_WIDGET];

// Keys of the button actions -> arming mode.
export const WIDGET_ACTIONS = {
  arm_away: ALARM_STATES.ARMED_AWAY,
  arm_home: ALARM_STATES.ARMED_HOME,
  arm_night: ALARM_STATES.ARMED_NIGHT,
  disarm: ALARM_STATES.DISARMED,
};

const MAX_ZONES = 8;

const t = (en, fr, de, es) => ({ en, fr, de, es });

export const STATE_LABELS = {
  [ALARM_STATES.DISARMED]: t('Disarmed', 'Désarmée', 'Unscharf', 'Desarmada'),
  [ALARM_STATES.ARMED_AWAY]: t(
    'Armed away',
    'Armée (absence)',
    'Scharf (abwesend)',
    'Armada (ausente)',
  ),
  [ALARM_STATES.ARMED_HOME]: t(
    'Armed home',
    'Armée (présence)',
    'Scharf (zu Hause)',
    'Armada (en casa)',
  ),
  [ALARM_STATES.ARMED_NIGHT]: t('Armed night', 'Armée (nuit)', 'Scharf (Nacht)', 'Armada (noche)'),
  [ALARM_STATES.ARMED_CUSTOM_BYPASS]: t(
    'Armed (custom bypass)',
    'Armée (zones exclues)',
    'Scharf (überbrückt)',
    'Armada (zonas anuladas)',
  ),
  [ALARM_STATES.ARMING]: t('Arming…', 'Armement…', 'Wird scharf geschaltet…', 'Armando…'),
  [ALARM_STATES.DISARMING]: t(
    'Disarming…',
    'Désarmement…',
    'Wird unscharf geschaltet…',
    'Desarmando…',
  ),
  [ALARM_STATES.TRIGGERED]: t('ALARM', 'ALARME', 'ALARM', 'ALARMA'),
  [ALARM_STATES.UNKNOWN]: t('Unknown', 'Inconnu', 'Unbekannt', 'Desconocido'),
};

const ALARM_TYPE_LABELS = {
  burglary: t('intrusion', 'intrusion', 'Einbruch', 'intrusión'),
  fire: t('fire', 'incendie', 'Feuer', 'incendio'),
  carbon_monoxide: t(
    'carbon monoxide',
    'monoxyde de carbone',
    'Kohlenmonoxid',
    'monóxido de carbono',
  ),
};

function stateColor(state) {
  if (state === ALARM_STATES.TRIGGERED) return WIDGET_COLORS.DANGER;
  if (state === ALARM_STATES.ARMING || state === ALARM_STATES.DISARMING)
    return WIDGET_COLORS.WARNING;
  if (state === ALARM_STATES.DISARMED) return WIDGET_COLORS.SUCCESS;
  if (state === ALARM_STATES.UNKNOWN) return WIDGET_COLORS.NEUTRAL;
  return WIDGET_COLORS.PRIMARY;
}

function stateValue(location) {
  const label = STATE_LABELS[location.state] ?? STATE_LABELS[ALARM_STATES.UNKNOWN];
  const type = ALARM_TYPE_LABELS[location.alarmType];
  if (location.state !== ALARM_STATES.TRIGGERED || !type) {
    return label;
  }
  return Object.fromEntries(
    Object.keys(label).map((lang) => [lang, `${label[lang]} (${type[lang]})`]),
  );
}

const ok = t('OK', 'OK', 'OK', 'OK');

function troubleRow(label, icon, problem, problemValue) {
  return {
    label,
    icon,
    value: problem ? problemValue : ok,
    color: problem ? WIDGET_COLORS.DANGER : WIDGET_COLORS.SUCCESS,
  };
}

const DETECTED = t('Detected', 'Détecté', 'Erkannt', 'Detectado');
const FAULT_BADGES = {
  [ZONE_KINDS.OPENING]: t('Open', 'Ouvert', 'Offen', 'Abierto'),
  [ZONE_KINDS.MOTION]: t('Motion', 'Mouvement', 'Bewegung', 'Movimiento'),
};

/** The badge of a zone and its severity (0 = most urgent). */
export function zoneBadge(zone) {
  if (zone.triggered) {
    return {
      severity: 0,
      text: t('Alarm', 'Alarme', 'Alarm', 'Alarma'),
      color: WIDGET_COLORS.DANGER,
    };
  }
  if (zone.tampered) {
    return {
      severity: 1,
      text: t('Tamper', 'Sabotage', 'Sabotage', 'Sabotaje'),
      color: WIDGET_COLORS.DANGER,
    };
  }
  if (zone.communicationFailure) {
    return {
      severity: 2,
      text: t('No signal', 'Hors ligne', 'Kein Signal', 'Sin señal'),
      color: WIDGET_COLORS.DANGER,
    };
  }
  if (zone.faulted) {
    return { severity: 3, text: FAULT_BADGES[zone.kind] ?? DETECTED, color: WIDGET_COLORS.WARNING };
  }
  if (zone.bypassed) {
    return {
      severity: 4,
      text: t('Bypassed', 'Exclue', 'Überbrückt', 'Anulada'),
      color: WIDGET_COLORS.INFO,
    };
  }
  if (zone.lowBattery) {
    return {
      severity: 5,
      text: t('Low battery', 'Pile faible', 'Batterie leer', 'Batería baja'),
      color: WIDGET_COLORS.WARNING,
    };
  }
  return { severity: 6, text: ok, color: WIDGET_COLORS.SUCCESS };
}

function zoneList(location) {
  const zones = location.zones
    .map((zone, index) => ({ zone, index, badge: zoneBadge(zone) }))
    .sort((a, b) => a.badge.severity - b.badge.severity || a.index - b.index)
    .slice(0, MAX_ZONES);
  return {
    type: 'card-list',
    display: 'list',
    items: zones.map(({ zone, badge }) => ({
      title: zone.name.slice(0, 60),
      subtitle: t(`Zone ${zone.id}`, `Zone ${zone.id}`, `Zone ${zone.id}`, `Zona ${zone.id}`),
      badge: { text: badge.text, color: badge.color },
    })),
  };
}

function button(label, icon, style, key, device, confirm = false) {
  return {
    type: 'button',
    label,
    icon,
    style,
    action: { key, params: { device }, ...(confirm ? { confirm: true } : {}) },
  };
}

/** The location a widget shows: the one of its `device` setting, or the first. */
function locationOf(service, settings) {
  const target = resolveExternalId(service.gladys, service.locations, settings?.device);
  return target?.location ?? service.locations[0];
}

function messageContent(text, ttl) {
  return { ttl_seconds: ttl, components: [{ type: 'text', variant: 'body', text }] };
}

/** Content of the alarm_panel widget. */
export function alarmPanelContent(service, { settings = {} } = {}) {
  const ttl = Math.min(Math.max(service.config.poll_frequency, 10), 3600);
  const location = locationOf(service, settings);
  if (!service.account) {
    return messageContent(MESSAGES.NOT_CONFIGURED, ttl);
  }
  if (!location) {
    if (service.authFailed) {
      return messageContent(MESSAGES.AUTH_FAILED, ttl);
    }
    if (service.online === false) {
      return messageContent(
        t(
          'Total Connect is unreachable for now.',
          'Total Connect est injoignable pour le moment.',
          'Total Connect ist derzeit nicht erreichbar.',
          'Total Connect no está disponible por ahora.',
        ),
        ttl,
      );
    }
    return messageContent(
      t(
        'Waiting for the first Total Connect refresh…',
        'En attente de la première lecture Total Connect…',
        'Warten auf die erste Total Connect-Abfrage…',
        'Esperando la primera lectura de Total Connect…',
      ),
      ttl,
    );
  }

  const device = panelIds(service.gladys, location).device;
  const components = [
    {
      type: 'value',
      label: t('Open zones', 'Zones ouvertes', 'Offene Zonen', 'Zonas abiertas'),
      icon: 'alert-triangle',
      value: location.zones.filter((zone) => zone.faulted || zone.triggered).length,
    },
    {
      type: 'value',
      label: t('Bypassed zones', 'Zones exclues', 'Überbrückte Zonen', 'Zonas anuladas'),
      icon: 'slash',
      value: location.zones.filter((zone) => zone.bypassed).length,
    },
    {
      type: 'status',
      items: [
        {
          label: location.name.slice(0, 40),
          icon: 'shield',
          value: stateValue(location),
          color: stateColor(location.state),
        },
        troubleRow(
          t('Mains power', 'Secteur', 'Netzstrom', 'Red eléctrica'),
          'zap',
          location.acLoss,
          t('Lost', 'Coupé', 'Ausgefallen', 'Cortada'),
        ),
        troubleRow(
          t('Panel battery', 'Batterie centrale', 'Zentralenbatterie', 'Batería central'),
          'battery',
          location.lowBattery,
          t('Low', 'Faible', 'Schwach', 'Baja'),
        ),
        troubleRow(
          t('Panel tamper', 'Sabotage centrale', 'Sabotage Zentrale', 'Sabotaje central'),
          'lock',
          location.tampered,
          t('Tampered', 'Saboté', 'Manipuliert', 'Saboteada'),
        ),
        {
          label: t('Total Connect', 'Total Connect', 'Total Connect', 'Total Connect'),
          icon: 'cloud',
          value:
            service.online === false
              ? t('Unreachable', 'Injoignable', 'Nicht erreichbar', 'No disponible')
              : t('Connected', 'Connecté', 'Verbunden', 'Conectado'),
          color: service.online === false ? WIDGET_COLORS.WARNING : WIDGET_COLORS.SUCCESS,
        },
      ],
    },
  ];
  if (location.zones.length > 0) {
    components.push(zoneList(location));
  }
  components.push(
    button(
      t('Arm away', 'Armer (absence)', 'Scharf (abwesend)', 'Armar (ausente)'),
      'lock',
      'primary',
      'arm_away',
      device,
    ),
    button(
      t('Arm home', 'Armer (présence)', 'Scharf (zu Hause)', 'Armar (en casa)'),
      'home',
      'secondary',
      'arm_home',
      device,
    ),
    button(
      t('Arm night', 'Armer (nuit)', 'Scharf (Nacht)', 'Armar (noche)'),
      'moon',
      'secondary',
      'arm_night',
      device,
    ),
  );
  if (settings.allow_disarm === true) {
    components.push(
      button(
        t('Disarm', 'Désarmer', 'Unscharf schalten', 'Desarmar'),
        'unlock',
        'danger',
        'disarm',
        device,
        true,
      ),
    );
  }
  return { ttl_seconds: ttl, components };
}

/** A tapped button of the alarm_panel widget: resolves the toast. */
export async function alarmPanelAction(service, { actionKey, params = {}, settings = {} }) {
  logger.info(`onWidgetAction <- ${ALARM_PANEL_WIDGET}.${actionKey}`);
  const mode = WIDGET_ACTIONS[actionKey];
  if (!mode) {
    throw new Error(`Unknown widget action: ${actionKey}`);
  }
  // The button is only shown when allowed, but a stale dashboard could still
  // send it: the setting is checked here too.
  if (mode === ALARM_STATES.DISARMED && settings.allow_disarm !== true) {
    throw new Error('Disarming from the dashboard is disabled in the widget settings');
  }
  await service.setMode(params.device, mode);
  const label = STATE_LABELS[mode];
  return t(
    `Command sent: ${label.en}`,
    `Commande envoyée : ${label.fr}`,
    `Befehl gesendet: ${label.de}`,
    `Orden enviada: ${label.es}`,
  );
}

/** Widget handlers, keyed like the manifest. */
export function createWidgets(service) {
  return {
    [ALARM_PANEL_WIDGET]: {
      get: (request) => alarmPanelContent(service, request),
      action: (actionKey, params, { settings } = {}) =>
        alarmPanelAction(service, { actionKey, params, settings }),
    },
  };
}

/**
 * Freshness nudge: ask the core to re-pull every widget now (rate-limited
 * core-side, dropped while disconnected).
 */
export function refreshWidgets(gladys) {
  for (const key of WIDGET_KEYS) {
    gladys.requestWidgetRefresh(key);
  }
}
