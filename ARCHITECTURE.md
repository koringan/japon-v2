# Japan Trip Planner : architecture

## Stack (tout gratuit)
- Next.js 16 / React 19 / TypeScript / Tailwind, hébergé sur Vercel (offre Hobby)
- Supabase (offre gratuite) : PostgreSQL, Auth anonyme, Realtime, RLS
- IA : API Gemini (palier gratuit, clé Google AI Studio), derrière une interface `AiProvider` ; modèle dans `GEMINI_MODEL`
- Carte : MapLibre + OpenStreetMap ; géocodage Nominatim (usage léger, attribution obligatoire : conditions à vérifier avant la mise en ligne)
- Temps de trajet : routage gratuit pour marche/voiture ; liaisons ferroviaires saisies en table, marquées « estimé »

## Principes
- Phase 1 : tout se fait côté navigateur, la sécurité repose sur les policies RLS et les fonctions SQL (`create_trip`, `create_invitation`, `join_trip`).
- Dès la Phase 3 : routes serveur (`app/api`) pour l'IA. La clé Gemini reste côté serveur ; le navigateur envoie son jeton Supabase, vérifié par la route.
- Identité : session anonyme Supabase persistante + table `participants`. Limite : effacer les données du navigateur fait perdre l'identité (récupération prévue en Phase 5).

## Arborescence
```
app/page.tsx              créer un voyage, mes voyages
app/join/[token]/         rejoindre via invitation
app/trip/[id]/            participants et invitations (temps réel) ; sous-pages envies (avec l'assistant IA), programme, carte
app/api/trips/[id]/     import, generate, assistant (routes serveur, clé Gemini côté serveur)
components/               Phase 2+ : cartes d'activités, calendrier, carte
lib/supabase.ts           client, session anonyme, messages d'erreur
lib/ai/                   Phase 3 : AiProvider + Gemini
supabase/migrations/      0001_init.sql (Phase 1), puis une migration par phase
```

## Schéma de base de données
- Phase 1 (fait) : `trips`, `participants`, `invitations`
- Phase 2 (fait, migration 0002) : `activities`, `votes` (priorité personnelle : indispensable / très intéressant / facultatif / pas pour moi), `comments`
- Phase 3 (fait, migration 0003) : `itinerary_versions` (remplace `Itinerary`, une version = un programme) → `itinerary_days` → `itinerary_items` (lien vers `activities`), `ai_history`
- Phase 4 (fait, migration 0004) : `locations` (coordonnées, source, statut vérifié / estimé ; indisponible = pas de ligne), `travel_legs` (cache des trajets à pied)
- Toutes les tables portent `trip_id` ; l'accès repose sur `is_member(trip_id)`.

## Étapes
1. Socle : voyage, invitations, participants, temps réel (fait)
2. Activités, priorités, votes, commentaires (fait) ; import depuis un lien (à venir avec la couche IA)
3. IA : import de lien, génération, équité, versions (fait) ; assistant conversationnel (modifications appliquées seulement après confirmation, sous forme de nouvelle version), restauration et comparaison de versions (fait) ; édition manuelle du programme (à venir)
4. Carte, géocodage, trajets à pied, horaires OSM affichés (fait) ; trajets en transports et horaires dans la génération (à venir)
5. Navigation, tableau de bord, reconnexion d'identité, limites anti-abus, en-têtes de sécurité, test multi-utilisateurs (`npm run test:smoke`), maintien en ligne (fait) ; édition manuelle du programme (à venir). Mise en ligne : voir TUTO.md

## Mise en route Phase 1
1. Créer un projet sur supabase.com (offre gratuite).
2. SQL Editor : exécuter `supabase/migrations/0001_init.sql`, puis `0002_activities.sql`, puis `0003_itinerary.sql`, puis `0004_locations.sql`, puis `0005_hardening.sql`, puis `0006_grants.sql`, puis `0007_arrival_departure.sql`.
3. Authentication > Sign In / Providers : activer « Allow anonymous sign-ins ».
4. `cp .env.example .env.local` puis renseigner l'URL et la clé du projet (Project Settings > API).
5. Clé IA : créer une clé sur aistudio.google.com, puis renseigner `GEMINI_API_KEY` et `GEMINI_MODEL` (nom exact d'un modèle gratuit, à vérifier dans AI Studio) dans `.env.local`. Jamais de préfixe `NEXT_PUBLIC_`.
6. `npm install && npm run dev`, ouvrir http://localhost:3000.
6. Test à plusieurs : créer un voyage, copier le lien d'invitation, l'ouvrir dans une fenêtre privée (autre participant), vérifier l'apparition en direct.
7. Déploiement : importer le dépôt sur Vercel et y ajouter les deux variables d'environnement.

## Vitesse

- **Une vague de requêtes par page** : le tableau de bord envoie ses 7 requêtes ensemble ; le programme et la carte récupèrent jours et créneaux en une requête imbriquée (`lib/versionContent.ts`), avec repli automatique sur les requêtes successives si la base refuse l'imbrication.
- **Mémoire de session** (`lib/pageCache.ts`) : revenir sur un onglet déjà vu affiche aussitôt ses dernières données, puis la page se rafraîchit. Rien n'est écrit sur disque ; le cache est vidé quand on quitte ou supprime un voyage.
- **Bannière en route dès le premier octet** : les pages du voyage affichent la bannière (image prioritaire) dans leur écran de chargement au lieu d'un simple « Chargement… », ce qui avance l’affichage de l’image d’environ 0,8 s en simulation mobile lente.
- **Connexion anticipée** à Supabase (`preconnect` dans `app/layout.tsx`, envoyé en en-tête HTTP `Link`).
- Analyse du poids du JavaScript : `npx next analyze --output` (le gros du poids est React/Next ; le code de l'application pèse ~20 ko compressés par page).

## Google Maps Platform (optionnel)
- Serveur : `lib/server/places.ts` et `app/api/trips/[id]/places/route.ts` appellent Places API (New) avec `GOOGLE_MAPS_API_KEY`. Recherche d'identifiant et références de photos en SKU « IDs Only » (gratuit) ; seul le téléchargement d'une photo et la recherche « À proximité » sont facturés, sous un budget par voyage et par 24 h (`reserve_places_units`, migration 0014, variable `GOOGLE_PLACES_DAILY_UNITS`).
- Conservation : seul le place ID est gardé (table `place_refs`) ; photos, noms de photos, notes et coordonnées Google ne sont jamais stockés, seulement affichés (mémoire de la page).
- Navigateur : `components/maps/TripMap.tsx` choisit Google Maps (`NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`) ou MapLibre/OpenStreetMap, avec repli automatique si Google refuse la clé. Sans aucune clé, le site reste entièrement fonctionnel.
- « À proximité » (bloc dans chaque envie, `components/NearbyInline.tsx`) : sans clé Google, la route `/api/trips/[id]/places` (action `nearby`) interroge l'API Overpass d'OpenStreetMap (`lib/server/osmNearby.ts`, deux serveurs publics, un User-Agent identifiable, une requête par clic) ; avec une clé Google elle utilise Places et retombe sur OpenStreetMap si Google est indisponible ou si le budget du jour est atteint. La position de l'envie vient de `locations` (géolocalisée à la demande par Nominatim, 1 requête par seconde). Résilience : trois instances Overpass (la suivante démarre après 2,5 s sans réponse, ou tout de suite après un échec ; la 1re réponse valable annule les autres), délai de 9 s par instance, réponses gardées 6 h en mémoire du serveur, toutes les erreurs par instance dans les journaux (`overpass: …`). Côté navigateur : bouton « Réessayer » et lien « … autour : voir sur Google Maps » (`lib/maps.ts`, `mapsNearbyUrl`, requête texte « restaurants près de <lieu> » car la recherche Maps URLs n'a pas de paramètre de centrage), disponible même quand la liste intégrée est en panne.

## Photos des lieux (gratuit, sans clé)

`lib/placeImages.ts`, appelé depuis le navigateur (Wikimedia accepte les appels directs) : 1) Wikimedia Commons (fichiers nommés d'après le lieu), 2) image de l'article Wikipédia du lieu (français/anglais, japonais si le nom en contient), 3) à défaut photo du quartier puis de la ville, étiquetée « Quartier » / « Ville ». Garde-fous : un article avec des coordonnées hors du Japon est refusé (homonymes) ; un quartier ou une ville exige des coordonnées au Japon et l'article exact ; auteur et licence sont lus sur Commons et affichés. Résultats gardés 30 jours dans le navigateur (`localStorage`), l'absence de photo 2 jours seulement, et jamais après une panne réseau ; 3 recherches en parallèle au plus. Les photos Google (si une clé est configurée) passent avant et ne sont, elles, jamais conservées.

## Animations de Kirby

Les images de Kirby sont **fournies** (`public/home/kirby-run.png`, `kirby-sit.png` pour le bouton, et `public/home/kirby/*.webp` pour les animations image par image, découpées de la planche « Eating Action / Walking Cycle »). Le code ne dessine aucune pose : il enchaîne ces images et ajoute des transformations (déplacement, échelle, rotation). Tout est en CSS (`app/globals.css`), compositeur seul (`transform`/`opacity`), et coupé avec `prefers-reduced-motion` (image de repos seule).

- Accueil (`components/KirbySushi.tsx`, bannière du tableau de bord) : boucle de 7 s. Trois images empilées (`eat-idle`, `eat-open`, `eat-happy`, 248×238) dont l'opacité bascule net (`steps(1,end)`) : repos → **bouche ouverte** (35-63 %) pendant que des anneaux d'aspiration et du vent attirent trois pièces (saumon, maki, tamago : SVG originaux, cibles calées sur la bouche à ≈ 0,60 × 0,41 de l'image) → gorgée → content (68-86 %, saut de joie, étincelles) → nouveau sushi. Tailles pilotées par `--k`.
- Envies (`AssistantPanel`, `.kirby-lane`) : pendant que l'IA répond, Kirby quitte le bouton et marche vers la droite pendant que le décor défile. Une bande de 4 poses (`walk-strip.webp`, 984×225) est lue dans une fenêtre clippée en 1-2-3-4-3-2 sur 0,6 s ; le sol pointillé avance de 3 points par cycle (pas de glissement) et les pétales défilent en `cqw` (sans support de `cqw`, seuls les pétales disparaissent). Le sélecteur de la bande est renforcé (`.kirby-lane .kirby-lane-bob .kirby-lane-strip`) car `.trip-layout … img { max-width: 100% }` serait sinon prioritaire.
- Limite des images sources : le damier de transparence était incrusté dans la planche, il a été détouré (bords érodés d'1 px) ; les poses de marche n'ont pas de chapeau et leurs pieds sont rognés à plat en bas. Remplacer les `.webp` par des PNG vraiment transparents et cohérents (même chapeau) améliorerait le rendu sans toucher au code, tant que les dimensions de chaque pose restent identiques.

## Worker de la carte OpenStreetMap

`scripts/copy-maplibre-worker.mjs` (lancé par `predev` et `prebuild`) copie le worker de MapLibre dans `public/maplibre/` (non versionné) et `OsmMap.tsx` lui donne cette adresse. Turbopack ne la retrouve pas tout seul : sans cela, les repères s'affichent mais pas le tracé du trajet du jour. Lancer `next build` directement, sans `npm run build`, saute cette copie.

## Mode « Aujourd'hui », frise des jours, repères et fiches

- `components/TodayCard.tsx` (accueil) : affiché entre les dates de départ et de retour si un programme existe, ou en aperçu avant le départ. Calculs purs dans `lib/today.ts` (`npm run test:today`), à l'heure de l'appareil. Les étapes cochées sont gardées dans `localStorage` (`jtp-fait:<voyage>`), donc propres à chaque appareil.
- `components/DayStrip.tsx` (programme) : `position: sticky`. `body` doit rester en `overflow-x: clip` : avec `hidden`, plus rien ne colle. Ancres `#jour-AAAA-MM-JJ`, couleurs par ville dans `lib/cityColors.ts`.
- Carte : `/carte?jour=AAAA-MM-JJ` ouvre une journée. Voir « Carte » ci-dessous.
- Envies : cartes compactes, détails dans `components/WishDialog.tsx` (`<dialog>` natif).

## Carte

- Moteurs interchangeables (`components/maps/types.ts`) : Google si `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` existe, sinon MapLibre avec le fond OpenFreeMap (gratuit, sans clé, sans garantie de disponibilité), et les images d'OpenStreetMap si ce fond ne répond pas en 7 s.
- Trajets : `/api/trips/[id]/travel` avec `shapes: true` renvoie le chemin à pied (OSRM de FOSSGIS, 1 requête par seconde au plus, moins de 3 km à vol d'oiseau). Copie dans `localStorage` (`lib/legStore.ts`). Au-delà, trait pointillé indicatif : le site ne calcule pas les transports.
- Calculs purs dans `lib/mapPlan.ts` (`npm run test:map`) : meilleur ordre, envies oubliées, tracés.
- Ajouter ou réordonner passe par `editLatestItinerary` : la dernière version est relue juste avant, puis une nouvelle est créée.
- Les lieux « Autour » venant de Google ne sont jamais posés sur une carte non Google (conditions d'utilisation).
- `Permissions-Policy` autorise `geolocation=(self)` pour « Autour de moi » ; la position ne quitte pas l'appareil.
