# Resideo Total Connect

Steuern Sie Ihre Resideo- / Honeywell-Alarmanlage über Total Connect 2.0 aus Gladys: scharf und unscharf schalten, den Zustand der Zentrale und jeder Zone (Türen, Fenster, Bewegung, Rauch...) verfolgen und in Ihren Szenen auf Alarme reagieren.

Die Integration nutzt die Total Connect-Cloud, dieselbe wie die offizielle App: Die Zentrale hat keine lokale API. Sie funktioniert mit den von Total Connect 2.0 unterstützten Zentralen (Lynx Touch, Lyric, ProA7, Vista...).

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store der externen Integrationen.
2. Suchen Sie **Resideo Total Connect** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Öffnen Sie den Tab **Konfiguration** der Integration:

- **Benutzername** und **Passwort**: die der Total Connect 2.0-App. Am besten legen Sie in der App einen eigenen Benutzer für Gladys an.
- **Benutzercode der Zentrale**: der Code, den Sie am Bedienteil eingeben (nur Ziffern), zum Scharf- und Unscharfschalten und Überbrücken von Zonen. Leer lassen, wenn Ihr Konto ohne Code scharf schaltet.
- **Aktualisierungsintervall**: wie oft die Zentrale abgefragt wird, standardmäßig 30 Sekunden (15 s bis 1 Stunde).

Speichern Sie und klicken Sie dann auf **Verbindung testen**: Die Integration listet die gefundenen Standorte und Zonen auf. Werden Benutzername oder Passwort abgelehnt, versucht es die Integration nicht weiter (damit Ihr Konto nicht gesperrt wird), bis Sie neue Zugangsdaten speichern.

Damit geöffnete Türen und Bewegungen in Echtzeit erscheinen, müssen die **Sensorereignisse** auf Ihrem Total Connect-Konto aktiviert sein (fragen Sie Ihren Errichter). Ohne sie meldet Total Connect eine Zone nur, wenn sie Alarm auslöst.

## Geräte

Öffnen Sie den Tab **Erkennung** und fügen Sie die Geräte hinzu:

- **eine Alarmzentrale pro Standort**, mit:
  - **Scharfschaltmodus**: eine Liste mit _Unscharf_, _Scharf (abwesend)_, _Scharf (zu Hause)_ oder _Scharf (Nacht)_ — so schalten Sie vom Dashboard aus scharf und unscharf;
  - **Status**: der vollständige Zustand (`disarmed`, `armed_away`, `armed_home`, `armed_night`, `armed_custom_bypass`, `arming`, `disarming`, `triggered`);
  - **Alarm**: 1, wenn der Alarm ausgelöst ist;
  - **Batterie schwach** und **Sabotage** der Zentrale;
- **ein Gerät pro Zone**, mit seinem Melder (_Offen_ für Tür oder Fenster, _Bewegung_, _Rauch_, _Kohlenmonoxid_, _Problem erkannt_ für einen Wasser- oder Temperaturmelder), seiner **Sabotage** und seiner **Batterie schwach**. Ein Handsender oder Paniktaster hat nur die beiden letzten.

## Szenen und Dashboards

### Szenen-Auslöser

- **Alarm ausgelöst**: Die Zentrale hat Alarm ausgelöst. Filter nach Zentrale und Art (Einbruch, Feuer, Kohlenmonoxid). Variablen: `alarm_type`, `location`, `zones` (die Zonen im Alarm).
- **Scharfschaltzustand geändert**: Die Zentrale wurde scharf oder unscharf geschaltet. Filter nach Zentrale und neuem Zustand. Variablen: `state`, `previous_state`, `location`.
- **Störung erkannt**: Netzausfall, schwache Batterie, Sabotage oder Melder außer Reichweite, an der Zentrale oder einer Zone. Filter nach Gerät und Problem. Variablen: `problem`, `name`.
- **Total Connect nicht erreichbar**: Gladys hat die Verbindung zu Total Connect oder zur Zentrale verloren. Variable: `reason`.

### Szenen-Aktionen

- **Alarm scharf schalten**: Zentrale und Modus wählen (abwesend, zu Hause, Nacht, abwesend sofort, zu Hause sofort). Ausgabe: `previous_state`.
- **Alarm unscharf schalten**: Ausgabe `previous_state`.
- **Zone überbrücken**: ignoriert eine Zone (ein offenes Fenster...) bis zum nächsten Unscharfschalten. Ausgabe: `zone`.
- **Überbrückungen aufheben**: nimmt alle überbrückten Zonen wieder in Betrieb. Ausgabe: `cleared_zones`.
- **Alarmstatus lesen**: der letzte bekannte Zustand für die folgenden Aktionen: `state`, `triggered`, `open_zones`, `bypassed_zones`, `ac_power_lost`, `low_battery`.

### Dashboard-Widget

Das Widget **Total Connect-Alarm** zeigt den Scharfschaltzustand, die Störungen der Zentrale (Netzstrom, Batterie, Sabotage), die Anzahl offener und überbrückter Zonen, die zuerst zu prüfenden Zonen sowie Schaltflächen zum Scharfschalten (abwesend, zu Hause, Nacht). Die Schaltfläche **Unscharf schalten** erscheint nur, wenn Sie sie in den Widget-Einstellungen aktivieren: Jeder, der das Dashboard sieht, könnte sie benutzen.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder eröffnen Sie ein Issue im [GitHub-Repository](https://github.com/prohand/gladys-resideo-total-connect/issues).
