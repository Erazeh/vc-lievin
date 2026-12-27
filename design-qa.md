# Liévin 2 · Contrôle de l’expérience de match

Contrôle du 27 décembre 2026 sur la saison 2026/2027. Le jeu de données FFVB du dépôt date du 24 décembre.
Le scénario extérieur utilise la rencontre **1MA046, Liévin 2 à Oignies 1**, journée 10.
L’horloge du navigateur de test et l’heure de publication ont été placées au 18 janvier pour obtenir cet accueil.
Le site livré utilise l’heure réelle et les données de la dernière publication. Aucune date de démonstration n’y est injectée.

## Maquette et réalisation

- [Cible normalisée](docs/qa/cible.jpg) issue de `maquette-lievin-deplacement.png`, image de 853 × 1844 pixels ramenée au cadre de 390 × 844. La différence de proportions est inférieure à 0,2 %.
- [Capture du navigateur](docs/qa/deplacement.jpg) en thème sombre à 390 × 844 pixels CSS. Le fichier mesure 390 × 844 pixels, soit un pixel de sortie par pixel CSS. La comparaison emploie la même échelle dans les deux colonnes.
- Les visuels du filet, du ballon et du groupe sont des illustrations générées. Ils ne documentent ni une salle précise ni l’effectif du club.

![Accueil complet, maquette à gauche et rendu navigateur à droite](docs/qa/comparaison.jpg)

La bande ci-dessous reprend les ordonnées 320 à 769 du même montage, agrandies à 150 %.
Les deux vues gardent le départ à 13h35, le trajet estimé à 25 min, le coup d’envoi à 15h00 et l’arrivée à 14h00.

![Comparaison des horaires, de la salle et des actions](docs/qa/horaires.jpg)

## Correctifs et arbitrages

| Passage | Constat | Correction vérifiée |
| --- | --- | --- |
| [Premier rendu](docs/qa/reference-initiale.jpg) | P1. La ligne des actions secondaires finissait à 799 px. La navigation commençait à 777 px. | L’affiche s’adapte à la hauteur disponible. Le bouton Itinéraire finit à 702 px et les actions secondaires à 752 px, avec 25 px de marge. |
| Premier rendu | P2. Le tracé du terrain passait derrière la date. Les chiffres étaient trop serrés. | Le tracé suit le texte. Les marges et l’approche d’Anton ont été reprises. Voir le [détail](docs/qa/horaires.jpg). |
| Petits écrans | P2. Le nom de l’équipe et la journée active pouvaient sortir du cadre de la poule. | Les badges s’effacent lorsque l’espace manque. La journée sélectionnée reste centrée après rotation à 320 px. |
| Paysage | P1. Avec des marges simulées de 47 px de chaque côté et de 21 px en bas, le bouton GPS dépassait de 17 px à 640 × 360. | Horaires côte à côte, 18 px de dégagement à 640 × 360 et 47 px à [844 × 390](docs/qa/paysage.jpg). Les commandes secondaires restent accessibles au défilement. |
| Chargement | P2. Sur un essai ralenti, le pied de page et les éléments de mesure déplaçaient le contenu. | Les dimensions de l’en-tête et du pied de page sont réservées. Les mesures sont superposées hors du flux. Décalage cumulé mesuré à 0 sur l’accueil et la fiche. |

**Écarts volontaires avec la maquette.** La photo finit à 293 px au lieu de 323 px. Cette place revient à l’adresse FFVB complète et au lien Fiche match. La barre supérieure conserve la date de récupération, l’installation et le thème. Le fond anthracite, l’encre ivoire, le rouge d’action et le lettrage condensé reprennent la hiérarchie de la maquette. Figtree sert aux adresses et aux libellés. L’image garde un cadrage distinct [sur ordinateur](docs/qa/ordinateur.jpg).

## Parcours vérifiés

- **Lisibilité** — Contrôle des sept vues principales sur 17 formats, de 320 × 640 à 1440 × 900. Pas de débordement horizontal non prévu détecté. Sur l’accueil extérieur à 360 × 720, le bouton finit à 582 px et la navigation commence à 662 px. À 390 × 844, il reste 75 px. Les textes et les commandes utiles survivent à la perte de la photo ou des polices.
- **Utilisation** — Clic et clavier sur les panneaux de guidage, d’agenda et d’affiche. Fermeture par Échap et retour du focus. Lien direct vers la fiche, retour depuis le calendrier, filtre Extérieur, vue poule J10, retour natif et restauration de la position. La projection de victoire 3–0 contre Lillers passe de 11 à 14 points et revient à 11 après réinitialisation.
- **Horaires** — Arrivée à 20h00 avant Lillers à 21h00. Le départ de Liévin vers Oignies disparaît une fois son heure passée. Passage au résultat attendu sans actualisation manuelle. Cas d’un report, d’une reprogrammation, d’un horaire absent et d’une salle à confirmer. Défaite de Liévin 2–3 à Wattignies et point pris au classement.
- **Partage** — Les 18 QR codes décodés contiennent chacun leur adresse canonique. Les 18 images de prévisualisation sont au format 1200 × 630. Contrôle du plan de site et des références locales des 19 pages. Les liens GPS de la rencontre à Oignies portent tous les coordonnées `50.472295, 2.994847`. L’événement Google Agenda commence à 14h00 UTC, soit 15h00 à Paris en janvier.
- **Version installable** — Passage de la version précédente à la nouvelle sur la même origine locale, avec conservation du thème et du choix Toute la poule. En réponse HTTP 503 simulée, les 18 fiches de saison ont été ouvertes sur neuf formats et leurs QR codes contrôlés. Avec 4,7 s de délai imposé à chaque requête, la fiche a affiché les données enregistrées en 2,1 s, puis repris la publication réseau sans rechargement. Les liens statiques et les horaires restent lisibles si le module ou le fichier de données manque.
- **Accessibilité et console** — axe-core sur neuf vues en thème sombre à 390 × 844 et en thème clair à 1280 × 800. Aucune violation signalée sur cet échantillon. Aucune erreur ni alerte applicative observée dans la console lors des parcours normaux.
- **Performance** — Mesures locales à 390 × 844, délai de 150 ms et débit simulé de 200 ko/s par ressource, sans ralentissement du processeur. Le contenu principal est apparu en 908 ms sur l’accueil et 904 ms sur la fiche. Les variantes mobiles pèsent entre 23 et 29 ko, les variantes larges entre 68 et 81 ko. Ces chiffres ne prédisent pas ceux des téléphones sur le terrain.

## Refaire les contrôles

1. Lancer `npm ci`, `npm test` puis `npm run build`. Ouvrir la version locale avec `npm run serve`.
2. Sur `match/2026-2027/1MA046/` avant le 24 janvier, vérifier la salle et l’heure du match contre le calendrier. Après cette date, choisir la prochaine rencontre à l’extérieur. Tester aussi un retour depuis `#calendrier?vue=club&lieu=away`.
3. Vérifier les thèmes, une largeur de 320 px, un petit écran en paysage et un grand écran. Refaire le trajet hors connexion après une visite complète en ligne. Contrôler que les données sont identifiées comme enregistrées.
4. Si nécessaire après publication, revenir sur le commit de la refonte par une PR de réversion, reconstruire et republier le site statique avec les dernières données FFVB. Vérifier la réactivation du cache précédent et les mêmes URL de match. Le service de notifications Cloudflare est indépendant.

**Limites.** La conclusion porte sur la comparaison visuelle et les parcours testés. Les essais physiques sur Safari iPhone et Chrome Android, VoiceOver et TalkBack, l’ouverture réelle des GPS, le partage natif, les notifications et un essai chronométré avec cinq joueurs restent à faire. Aucune notification, invitation ou publication de démonstration n’a été envoyée. Aucun écart visuel bloquant ou important ne subsiste dans le périmètre observé.

final result: passed
