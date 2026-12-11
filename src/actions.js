// -----------------------------------------------------------------------------
// Manifest actions (buttons of the Configuration screen).
//
// `test_connection`: log in to Total Connect and read the account now, then
// say what was found under the button. index.js registers it with
// `gladys.onAction`; a failure is thrown, and its message shown instead.
// -----------------------------------------------------------------------------

// Keys of the manifest `actions`, each with a handler in index.js.
export const MANIFEST_ACTIONS = ['test_connection'];

/** The message shown under the button after a successful test. */
export function testConnectionMessage(locations) {
  const zones = locations.reduce((count, location) => count + location.zones.length, 0);
  const names = locations.map((location) => location.name).join(', ');
  if (locations.length === 0) {
    return {
      en: 'Connected, but no alarm panel was found on this Total Connect account.',
      fr: "Connecté, mais aucune centrale d'alarme n'a été trouvée sur ce compte Total Connect.",
      de: 'Verbunden, aber auf diesem Total Connect-Konto wurde keine Alarmzentrale gefunden.',
      es: 'Conectado, pero no se encontró ninguna central de alarma en esta cuenta de Total Connect.',
    };
  }
  return {
    en: `Connected: ${locations.length} location(s) (${names}), ${zones} zone(s). Add them from the Discovery tab.`,
    fr: `Connecté : ${locations.length} site(s) (${names}), ${zones} zone(s). Ajoutez-les depuis l'onglet Découverte.`,
    de: `Verbunden: ${locations.length} Standort(e) (${names}), ${zones} Zone(n). Fügen Sie sie im Tab Erkennung hinzu.`,
    es: `Conectado: ${locations.length} ubicación(es) (${names}), ${zones} zona(s). Añádalas desde la pestaña Descubrimiento.`,
  };
}
