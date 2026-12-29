# Tableau de Bord - Suivi des Chantiers \& TODOs (bq-hub)

Ce document centralise l'ensemble des tâches de nettoyage, d'interconnexion, de refactoring et d'évolutions futures pour l'écosystème **bq-hub**. Il sert de feuille de route pour les sessions de développement et de tests.

---

## Processus d'Audit \& Validation (Par Application)

Pour chaque application du hub, nous procédons de manière séquentielle selon le protocole rigoureux suivant (en s'appuyant sur notre script de diagnostic automatique : `node scripts/audit-app.js <nom-app>`) :

1. **Audit des Styles Inline** : Lancer le script d'audit pour l'app concernée afin d'identifier tous les composants ou balises HTML possédant un attribut `style="..."` codé en dur, et les migrer vers des classes CSS réutilisables ou des styles locaux `<style scoped>`.
2. **Audit des Redondances CSS** : Vérifier si des fichiers ou composants contiennent des classes CSS qui font doublon avec le style global de `@bq/theme` afin d'uniformiser au maximum le design. Ne surcharger que pour des besoins très spécifiques.
3. **Intégration du Système de Toasts** : Lancer le script d'audit pour vérifier la présence d'alertes natives, et remplacer l'ensemble de ces appels `alert(...)` par notre composant global de notifications réactives `useToast` issu de `@bq/theme`.
4. **Vérification des TODOs Spécifiques** : Analyser s'il y a des actions TODO particulières mentionnées pour l'application dans ce document ou dans son propre README, et les implémenter.
5. **Build de Validation Global** : Lancer un build de production complet (`npm run build`) pour s'assurer de l'absence de régressions, d'erreurs TypeScript ou de compilation.
6. **Lancement en Développement** : Lancer le serveur local de l'application (`npm run dev:<app>`).
7. **Revue Finale \& Peaufinage Utilisateur** : Vérification manuelle en direct des textes, de la syntaxe, de l'ergonomie et du rendu visuel par l'utilisateur pour corriger ou ajuster selon ses préférences.

## Charte Graphique \& UX Standardisée (Règles Design System)

Lors de l'audit et de l'intégration de chaque application, nous appliquons rigoureusement ces règles de style unifiées pour homogénéiser l'écosystème :

1. **Palette de Marque stricte à 2 Couleurs (Doux/Pastel)** :

   * Chaque application possède exclusivement une couleur principale (`--color-primary`) et une couleur secondaire (`--color-secondary`), définies de façon centralisée dans `@bq/theme` (ex: Bleu et Violet pour `bq-bank`).
   * Tout code couleur hexadécimal `#...` ou `rgb/rgba` en dur est interdit localement dans l'application.
2. **Couleurs Sémantiques d'Alerte (Vives/Néons)** :

   * Les indicateurs d'état ou d'alertes utilisent les variables sémantiques universelles : `success` (vert vif), `warning` (orange vif), `danger` (rouge vif), et `info` (bleu vif) pour contraster avec la douceur pastel de l'application.
   * Les icônes ou badges de catégories (ex: types de comptes) utilisent `color-mix` pour des fonds translucides dynamiques : `color-mix(in srgb, var(--color-X) 10%, transparent)`.
3. **Texture des Boutons (Solid vs Outline) pour l'UX** :

   * **Bouton Plein (Solid)** (`.btn-primary` ou `.btn-secondary`) : Réservé aux actions **sûres** qui n'altèrent pas les données existantes (ex : enregistrer, exporter les données, générer des données de démo).
   * **Bouton Contour (Outline)** (`.btn-outline` + `.btn-X`) : Réservé aux actions **dangereuses/mutatives** qui impactent, écrasent ou connectent des données réelles (ex : se connecter à Drive, importer une sauvegarde, réinitialiser).
   * **Bouton Neutre** (`.btn-neutral`) : Bouton gris ardoise réservé aux annulations pour ne pas polluer l'écran.

---

## Chantiers Transversaux (Toutes applications)

Ces tâches concernent l'homogénéisation de l'expérience utilisateur et de la base de code sur l'ensemble du monorepo.

* [x] **Remplacement des alertes natives** : Remplacer tous les appels JavaScript `alert(...)` par des bannières de notification non-bloquantes ou des fenêtres modals élégantes (ex: dans `bq-health` lors de l'enregistrement de rendez-vous, etc.). *(✔️ Fait pour `bq-bank`, `bq-car`, `bq-cloth`, `bq-coach`, `bq-cook`, `bq-health`, `bq-learn`, `bq-play` et `bq-watch`)*
* [x] **Nettoyage CSS Global (Refactoring)** :

  * Supprimer les styles locaux redondants dans les fichiers `style.scss` locaux qui font doublon avec `@bq/theme`.
  * Migrer les styles en dur (attributs `style="..."` restants dans les templates Vue) vers des classes utilitaires communes de `@bq/theme` ou des styles locaux `<style scoped>`.

---

## Feuille de Route \& Évolutions par Application

### Global à toutes les apps

* [x] **Boutons CRUD** : Dans les settings, les boutons de modification et de suppression sont colorés ; je les préfère gris et colorés seulement au survol. Et la couleur pour le bouton "éditer" est le bleu "info", pas la couleur principale.
* [x] **Centralisation css** : Centraliser les éléments css globaux (card, btn, etc.) dans le theme global.

### bq-graph

* [ ] **bq-graph — Suppression des développements spécifiques** : Retirer les fonctionnalités héritées de l'ancien `bq-metrics` qui ne sont plus utiles (modèles de saisie).
* [ ] **Graphiques complexes (`CollectionChartsView.vue`)** :

  * Superposition multi-séries (comparer plusieurs périodes sur un même tracé).
  * Double Axe Y (ex: afficher kilomètres cumulés vs. vitesse moyenne).
* [ ] **Indicateurs de tendance (Trends)** : Ajouter des variations calculées (ex : `+5%` ou `-2 €`) sur l'écran d'accueil.

### bq-stash (Nouveau module de recensement)

*Application / module à concevoir pour répertorier le patrimoine personnel.*

* [ ] **Mode A : Garanties \& Assurances** (High-tech, électroménager, meubles, calcul valeur patrimoine).
* [ ] **Mode B : Technique \& Entretien** (Notices PDF, notes d'entretien, alertes révisions).
* [ ] **Mode C : Collectionneur \& Partage** (Vinyles, livres, jeux, suggestion au hasard).
* [ ] **Interconnexions** : suggestions de dépenses vers `bq-bank` et interconnexions ludiques avec `bq-play`.

## Retours utilisateur traités récemment

* [x] **bq-learn** : cartes passées en « Recto/Verso », ajout du mode aléatoire (Recto ou Verso avec recherche de correspondance), nom du paquet affiché en haut de la carte, révision régulière garantie pour toutes les boîtes Leitner, et plage de séance calée de 12h à 12h.
* [x] **bq-cook** : ajout de produits habituels (sélection parmi les stocks) et non-habituels (saisie libre) dans la liste de courses ; saisie de la quantité par part par ingrédient dans les recettes, calcul automatique selon les parts à la préparation et ajustement libre des quantités totales à décompter du stock.
* [x] **bq-play** : correction de la modification de partie dans l'historique (dé-proxification avant mise à jour IndexedDB + notification toast), et pré-sélection automatique du vainqueur selon les conditions pré-établies (score max, limite atteinte en mode gagnant ou perdant, coop) tout en restant modifiable.
* [x] **bq-health** : bouton « Rattraper un oubli » déplacé au bas de chaque carte de traitement actif à côté du bouton de prise.
* [x] **bq-learn** : lancement des séances réparé, decks modifiables (nom et description), sélection conservée pendant les modifications de cartes.
* [x] **Assistant Gemini** : conversations et propositions conservées par app jusqu’à « Terminer la tâche » ; accès déplacé près du bouton d’enregistrement de la configuration.
* [x] **bq-cloth** : données proposées par Gemini dé-proxifiées avant écriture IndexedDB.
* [x] **bq-watch** : actions « Je l’ai vu », dupliquer et supprimer remplacées par des icônes compactes dans « À voir ».
* [x] **Sync Google Drive** : périmètre des données filtré par app dans le fichier commun, fusion limitée aux lignes modifiées et upload évité si rien n’a changé. `bq-graph` conserve toutes les collections et l’inbox financière reste partagée entre les apps qui l’utilisent.

## Retours utilisateur à traiter
*(Tous les retours utilisateur actuels ont été traités)*
