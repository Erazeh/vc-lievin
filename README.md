# VC Liévin · Régionale 1 Masculins

Le site de l'équipe **Liévin 2** (Régionale 1 Masculins Hauts-de-France, poule A), alimenté par le
[calendrier officiel FFVB](https://www.ffvbbeach.org/ffvbapp/resu/vbspo_calendrier.php?saison=2026/2027&codent=LIFL&poule=1MA)
et mis à jour automatiquement plusieurs fois par jour.

## Ce que propose le site

- **Accueil** : prochain match, infos pratiques le jour J ou dernier résultat selon le moment, avec le classement
  et le récapitulatif de la journée. Le compte à rebours apparaît à l’approche du coup d’envoi.
- **Fiche match** : lien permanent par saison et code FFVB, par exemple `match/2026-2027/1MA045/`.
  Le même lien affiche l’avant-match, un report éventuel et le résultat officiel. L’aperçu WhatsApp est généré
  avec le contenu de la fiche. Itinéraire, agenda et QR code téléchargeable restent accessibles depuis la même page.
- **Calendrier** : les 18 matchs (filtres domicile / extérieur / à venir / joués), détail de chaque rencontre,
  feuille de match officielle, ajout à l'agenda, et toute la poule journée par journée.
- **Abonnement agenda** : `calendar/lievin-2.ics` se met à jour tout seul dans le téléphone des joueurs et supporters
  (changement d'horaire, report, score).
- **Classement** : tableau complet, forme sur 5 matchs, évolution des places semaine par semaine,
  simulateur « Et si… ? ».
- **Adversaires** : rose des déplacements, kilométrage de la saison, fiche de chaque équipe (salles, résultats,
  confrontations).
- **Stats** : sets, tie-breaks, sets serrés, domicile / extérieur, écart de points set par set, attaque et défense
  comparées, records.
- **Affiches** en format publication (1080 × 1350) et story (1080 × 1920), application installable sur l'écran d'accueil
  du téléphone, thème clair et sombre.

## Application iPhone et Android

Le site est une **application web installable** : une seule app pour iPhone et Android, sans App Store ni Play Store,
sans compte, gratuite et toujours à jour.

- Page **Application** (`#app`, bouton téléphone en haut) : étapes d'installation adaptées à l'appareil détecté
  (iPhone, Android, ordinateur), alerte si le lien est ouvert dans Instagram / Facebook / Messenger,
  bouton d'installation en un geste sur Android et ordinateur.
- **QR code** à montrer à l'entraînement et **affiche à imprimer** pour le gymnase : le code ouvre directement la page
  d'installation.
- Une fois installée : plein écran, fonctionne hors connexion, raccourcis (appui long sur l'icône Android),
  données rechargées à chaque retour dans l'app, pastille sur l'icône quand un résultat arrive.

## Notifications

Le dossier `push/` contient un petit service Cloudflare Workers (gratuit) :

- l'app installée s'y abonne (`/subscribe`) avec les sujets choisis : rappels de match (veille 18h et 3 h avant,
  avec l'heure de départ), résultats, changements d'horaire ou de salle, arbitrages du club ;
- toutes les 15 minutes, il relit `data/data.json` du site, détecte ce qui est nouveau et envoie les notifications
  (Web Push chiffré, compatible iPhone iOS 16.4+ et Android) ;
- les rappels, reports et résultats ouvrent la fiche du match. Un report suspend les rappels jusqu’à la confirmation
  d’une nouvelle date. Une correction de score ouvre la même fiche ;
- `npm test` dans `push/` vérifie le chiffrement avec l'implémentation de référence et la détection des événements.

Mise en service (une fois) :

```bash
cd push && npm install
npx wrangler login
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler deploy
```

Puis renseigner l'adresse du service dans `site.config.json` (`pushApi`). La clé publique (`vapidPublicKey`)
y est déjà ; la clé privée ne doit jamais être publiée.

Lors de la première mise en ligne des fiches match, publier GitHub Pages avant de déployer le Worker qui envoie
leurs liens dans les notifications.

## Rapidité des mises à jour

GitHub retarde ses tâches programmées de plusieurs heures. Le service `push/` (ponctuel) lance donc lui-même le workflow :

- chaque matin vers 6h30 (mise à jour complète) ;
- après chaque match de la poule, toutes les 30 min jusqu'à la publication du score (mode rapide `--quick` :
  calendrier et classement seulement, une seule page FFVB lue) ;
- jamais plus de 8 h sans mise à jour en journée.

Il lui faut un jeton GitHub à droits réduits (secret `GITHUB_TOKEN` du service : jeton « fine-grained » limité au dépôt,
permission *Actions : lecture et écriture*). Après chaque publication, le workflow prévient le service (`/refresh`, clé partagée
`PUSH_REFRESH_KEY` / `REFRESH_KEY`) qui envoie aussitôt les notifications. En cas d'échec, ou si les données ont plus de 30 h,
une alerte part vers les abonnés « Alertes techniques » (interrupteur dans *Application › Infos techniques*).

GitHub Pages reçoit le dossier `dist/`, produit par `npm run build`. La compilation génère la page d’accueil,
les fiches de Liévin 2, leurs images de partage et le plan du site. Les pages de match affichent aussi un résumé
lisible avant le chargement du JavaScript.

## Comment marche la mise à jour

`scripts/update.mjs` (Node 20+, sans dépendance) :

1. lit la page FFVB de la poule (classement + 90 matchs) ;
2. lit quelques fiches de match PDF pour récupérer l'adresse des salles et les couleurs des clubs ;
3. géolocalise les salles (API Adresse du gouvernement) et calcule le trajet depuis la salle de Liévin (OSRM) ;
4. écrit `data/data.json` et les calendriers `calendar/*.ics`.

Au changement de saison dans la configuration, le script conserve la dernière publication de la saison précédente
dans `data/seasons/`. La compilation continue de produire ses anciennes adresses de match.

Le workflow GitHub `.github/workflows/mise-a-jour.yml` le lance chaque matin, le samedi et le dimanche soir,
enregistre les données et republie le site sur GitHub Pages. Si la FFVB est injoignable, le site garde les données
de la veille (la pastille « Mis à jour » passe à l'orange au-delà de 36 h).

Pour forcer une mise à jour : onglet **Actions** du dépôt → « Mise à jour FFVB » → **Run workflow**.

## Réglages (`site.config.json`)

| Clé | Rôle |
| --- | --- |
| `season`, `codent`, `poule` | la poule FFVB suivie (à changer à chaque nouvelle saison) |
| `team` | le nom exact de l'équipe sur le site FFVB (`LIEVIN 2`) |
| `siteUrl` | l'adresse publique du site (utilisée dans les partages et les agendas) |
| `arrivalBufferMinutes` | arrivée conseillée avant le coup d'envoi (60 par défaut) |
| `matchDurationMinutes` | durée d'un match dans les agendas |
| `zones.promotion`, `zones.relegation` | nombre de places montantes / descendantes à colorer dans le classement (0 = rien) |
| `displayNames`, `shortNames` | orthographe et abréviation des équipes |

## En local

```bash
npm ci
npm run serve
```

Puis ouvrir http://localhost:8080. Le serveur utilise les données déjà présentes dans le dépôt.
Pour relire la FFVB et reconstruire le site, lancer `npm run update` puis `npm run build`.
`npm test` vérifie les états de match, la génération des pages et la stabilité de leurs liens.
