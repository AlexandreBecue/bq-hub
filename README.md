# bq-hub

Monorepo de Progressive Web Apps personnelles, utilisables hors ligne. Les applications partagent le design system `@bq/theme` et le moteur local-first `@bq/db-sync`.

## Applications

| Application | Usage |
| --- | --- |
| `bq-bank` | Comptes, opérations et budgets |
| `bq-car` | Véhicules, entretiens et carburants |
| `bq-cloth` | Dressing, tenues et lessives |
| `bq-coach` | Entraînements, cardio et planification |
| `bq-cook` | Stocks, recettes, repas et courses |
| `bq-graph` | Collections dynamiques et graphiques |
| `bq-health` | Santé, traitements et rendez-vous |
| `bq-learn` | Decks et flashcards à répétition espacée |
| `bq-play` | Ludothèque et scores de parties |
| `bq-watch` | Cinémathèque, watchlist et débriefs |

Chaque application utilise sa propre base IndexedDB. `packages/theme` fournit l’interface et les composants partagés ; `packages/db-sync` contient le schéma Dexie, les sauvegardes JSON et la synchronisation Google Drive.

## Google Drive

Les applications utilisent le même fichier privé `bq-hub-sync.json` dans le dossier `appDataFolder` de Google Drive. La synchronisation garde ce fichier commun tout en limitant les données locales fusionnées par une application aux collections dont le nom commence par son préfixe, puis aux enregistrements, vues et modèles rattachés à ces collections. `bq-graph` synchronise toutes les collections. L’inbox financière transversale reste partagée entre `bq-bank`, `bq-car`, `bq-cook` et `bq-health`.

La fusion conserve les données des autres apps dans le fichier partagé et utilise les horodatages `updatedAt` / `createdAt` pour arbitrer les conflits. Les suppressions logiques (`deletedAt`) sont synchronisées. Seules les lignes locales nouvelles ou modifiées sont écrites dans IndexedDB, et le fichier Drive n’est renvoyé que si son contenu a changé.

Les préférences navigateur préfixées `bq-` ou `bq_` sont également incluses dans les réglages de la sauvegarde ; les clés d’authentification Drive et les états d’onglet sont exclus.

## Assistant Gemini

La clé et le modèle Gemini sont configurés depuis les paramètres. L’assistant de chaque app reçoit la base locale de cette app. Sa conversation et ses propositions en attente sont conservées localement par application jusqu’au clic sur **Terminer la tâche**.

## Développement

Depuis la racine du monorepo :

```bash
npm install
npm run dev:learn
npm run build
```

Les scripts `dev:<app>` sont définis dans le `package.json` racine, par exemple `dev:bank`, `dev:car`, `dev:cloth`, `dev:coach`, `dev:cook`, `dev:graph`, `dev:health`, `dev:learn`, `dev:play` et `dev:watch`.

Les chantiers encore ouverts et le module envisagé `bq-stash` sont suivis dans [TODO.md](TODO.md).
