# Resideo Total Connect

Pilotez votre alarme Resideo / Honeywell via Total Connect 2.0 depuis Gladys : armez, désarmez, suivez l'état de la centrale et de chaque zone (portes, fenêtres, mouvements, fumée...) et réagissez aux alarmes dans vos scènes.

L'intégration passe par le cloud Total Connect, le même que l'application officielle : la centrale n'a pas d'API locale. Elle fonctionne avec les centrales prises en charge par Total Connect 2.0 (Lynx Touch, Lyric, ProA7, Vista...).

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Resideo Total Connect** et cliquez sur **Installer**.
3. Attendez le démarrage du conteneur : l'intégration apparaît dans la liste.

## Configuration

Ouvrez l'onglet **Configuration** de l'intégration :

- **Nom d'utilisateur** et **Mot de passe** : ceux de l'application Total Connect 2.0. Le mieux est de créer un utilisateur dédié à Gladys dans l'application.
- **Code utilisateur de la centrale** : le code que vous tapez sur le clavier (chiffres uniquement), utilisé pour armer, désarmer et exclure des zones. Laissez vide si votre compte arme sans code.
- **Intervalle de rafraîchissement** : fréquence de lecture de la centrale, 30 secondes par défaut (de 15 s à 1 heure).

Enregistrez, puis cliquez sur **Tester la connexion** : l'intégration liste les sites et les zones trouvés. Si le nom d'utilisateur ou le mot de passe est refusé, l'intégration arrête d'essayer (pour ne pas bloquer votre compte) jusqu'à ce que vous enregistriez de nouveaux identifiants.

Pour voir les ouvertures et les mouvements en temps réel, les **événements des capteurs** doivent être activés sur votre compte Total Connect (demandez-le à votre installateur). Sans eux, Total Connect ne signale une zone que lorsqu'elle déclenche l'alarme.

## Appareils

Ouvrez l'onglet **Découverte** et ajoutez les appareils :

- **une centrale d'alarme par site**, avec :
  - **Mode d'armement** : une liste pour choisir _Désarmée_, _Armée (absence)_, _Armée (présence)_ ou _Armée (nuit)_ — c'est ainsi que vous armez et désarmez depuis le tableau de bord ;
  - **État** : l'état complet (`disarmed`, `armed_away`, `armed_home`, `armed_night`, `armed_custom_bypass`, `arming`, `disarming`, `triggered`) ;
  - **Alarme** : 1 quand l'alarme sonne ;
  - **Pile faible** et **Sabotage** de la centrale ;
- **un appareil par zone**, avec son capteur (_Ouvert_ pour une porte ou une fenêtre, _Mouvement_, _Fumée_, _Monoxyde de carbone_, _Problème détecté_ pour une sonde d'inondation ou de température), son **Sabotage** et sa **Pile faible**. Une télécommande ou un bouton panique n'a que les deux derniers.

## Scènes et tableaux de bord

### Déclencheurs de scène

- **Alarme déclenchée** : la centrale est passée en alarme. Filtre par centrale et par type (intrusion, incendie, monoxyde de carbone). Variables : `alarm_type`, `location`, `zones` (les zones en alarme).
- **État d'armement modifié** : la centrale a été armée ou désarmée. Filtre par centrale et par nouvel état. Variables : `state`, `previous_state`, `location`.
- **Défaut détecté** : coupure secteur, pile faible, sabotage ou capteur hors de portée, sur la centrale ou une zone. Filtre par appareil et par problème. Variables : `problem`, `name`.
- **Total Connect injoignable** : Gladys a perdu la connexion à Total Connect ou à la centrale. Variable : `reason`.

### Actions de scène

- **Armer l'alarme** : choisissez la centrale et le mode (absence, présence, nuit, absence immédiat, présence immédiat). Sortie : `previous_state`.
- **Désarmer l'alarme** : sortie `previous_state`.
- **Exclure une zone** : ignore une zone (une fenêtre ouverte...) jusqu'au prochain désarmement. Sortie : `zone`.
- **Annuler les exclusions** : remet en service toutes les zones exclues. Sortie : `cleared_zones`.
- **Lire l'état de l'alarme** : le dernier état connu, pour les actions suivantes : `state`, `triggered`, `open_zones`, `bypassed_zones`, `ac_power_lost`, `low_battery`.

### Widget de tableau de bord

Le widget **Alarme Total Connect** affiche l'état d'armement, les défauts de la centrale (secteur, batterie, sabotage), le nombre de zones ouvertes et exclues, les zones à vérifier en premier, et des boutons pour armer en absence, en présence ou en nuit. Le bouton **Désarmer** n'apparaît que si vous l'activez dans les réglages du widget : toute personne qui voit le tableau de bord pourrait l'utiliser.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-resideo-total-connect/issues).
