# Mettre le site en ligne (environ 30 minutes, gratuit)

À faire sur un ordinateur. Il te faut 4 comptes gratuits : **GitHub**, **Supabase**, **Vercel**, **Google AI Studio**.

## 1. Préparer les fichiers
Décompresse `japan-trip-planner.zip`. Tu obtiens un dossier `japan-trip-planner`.

## 2. Supabase (la base de données)
1. Sur supabase.com : **New project**. Choisis un nom, un mot de passe (note-le), une région en Europe. Attends 2 minutes.
2. Menu **SQL Editor** > **New query**. Ouvre dans le dossier `supabase/migrations` le fichier `0001_init.sql`, copie tout, colle, clique **Run**. Recommence avec `0002`, `0003`, `0004`, `0005`, `0006`, `0007`, **dans cet ordre**. Chaque fois, tu dois voir « Success ».
   Le fichier `0006_grants.sql` est indispensable : depuis octobre 2026, Supabase n'autorise plus l'accès aux nouvelles tables sans lui. Si tu as déjà exécuté `0001` à `0005`, exécute seulement `0006`, puis `0007`.
3. Menu **Authentication** > **Sign In / Providers** : active **Allow anonymous sign-ins**, puis Save.
4. Menu **Project Settings** > **API** : note l'**URL** du projet et la clé publique (nommée « anon » ou « publishable »).

## 3. Clé IA (Google)
1. Sur aistudio.google.com : **Get API key** > crée une clé et note-la.
2. Dans AI Studio, repère un modèle « Flash » disponible gratuitement et note son **nom exact** (par exemple `gemini-3.8-flash`).

## 4. GitHub (le dépôt du code)
1. Sur github.com : **New repository**, nom `japan-trip-planner`, **Private**, Create.
2. Clique **uploading an existing file**, glisse **tout le contenu** du dossier `japan-trip-planner` (pas le dossier lui-même), puis **Commit changes**.
   Vérifie que `package.json`, `vercel.json` et les dossiers `app`, `lib`, `supabase` sont bien visibles.

## 5. Vercel (le site)
1. Sur vercel.com, connecte-toi avec GitHub. **Add New** > **Project** > importe `japan-trip-planner`.
2. Ouvre **Environment Variables** et ajoute ces 4 variables (nom exact, puis valeur) :
   - `NEXT_PUBLIC_SUPABASE_URL` : l'URL complète de l'étape 2.4, qui commence par `https://` et finit par `.supabase.co` (pas seulement l'identifiant du projet)
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` : la clé **publique** de l'étape 2.4, sans espace ni guillemets (jamais la clé « secret » ou « service_role »)
   - `GEMINI_API_KEY` : la clé de l'étape 3.1
   - `GEMINI_MODEL` : le nom du modèle de l'étape 3.2
3. Clique **Deploy**. Au bout d'une ou deux minutes, Vercel te donne l'adresse de ton site.

## 6. Premier test
1. Ouvre l'adresse, crée un voyage (avec les dates), puis sur la page du voyage crée un lien d'invitation.
2. Envoie-le aux autres : ils saisissent leur prénom et ils sont dedans.
3. Ajoute des envies, clique **Géolocaliser** sur la carte, puis **Générer le programme**.

Ouvre ensuite `ton-site/diagnostic` : cette page vérifie la configuration, la connexion et l'accès à chaque table, et te dit quoi corriger.

Si tu changes une variable dans Vercel, relance un déploiement (**Deployments** > les trois points > **Redeploy**).

## 7. Que le site reste actif
- **Supabase gratuit met le projet en pause s'il reste inactif environ une semaine.**
- C'est déjà géré : `vercel.json` déclenche **chaque jour** une petite requête vers la base. Tu n'as rien à faire. Vérifie une fois dans Vercel > ton projet > **Settings** > **Cron Jobs** : une tâche `/api/keepalive` doit apparaître.
- Supabase ne donne pas de garantie absolue. Si tu reçois un e-mail « projet bientôt en pause », ouvre simplement le tableau de bord Supabase : cela compte comme activité. Si le projet est déjà en pause, clique **Resume project** (tes données sont conservées).
- Le site lui-même (Vercel) reste en ligne sans rien faire.

## 8. Vérifier la sécurité (optionnel, 5 minutes)
Sur ton ordinateur, avec Node.js installé : copie `.env.example` en `.env.local`, remplis les valeurs, puis dans le dossier : `npm install` et `npm run test:smoke`. Tu dois lire « Tout est OK ». Ensuite, supprime le voyage « TEST automatique » dans Supabase (**Table Editor** > `trips`).

### Vérifier en conditions réelles (5 minutes)
- **Migrations** : dans Supabase > SQL Editor, lance `select proname from pg_proc where proname in ('leave_trip', 'delete_trip');`. Tu dois voir deux lignes. Sinon, exécute `supabase/migrations/0013_leave_delete_trip.sql` (sans lui, « Quitter le voyage » et « Supprimer le voyage » échouent).
- **Photos** : `npm run test:photos` interroge les vraies API Wikimedia sur 10 lieux (ou les tiens : `npm run test:photos -- "Nom | Quartier | Ville"`) et indique, pour chacun, si la photo est celle du lieu, un repli quartier/ville ou rien, avec la source et le crédit.
- **Sécurité et temps réel** : `npm run test:smoke` (voir ci-dessus).

## 9. Photos Google, « À proximité » et carte Google (optionnel, payant au-delà des quotas gratuits)
Sans cette étape, le site marche déjà : photos trouvées automatiquement et gratuitement (Wikimedia Commons, puis l'article Wikipédia du lieu ; à défaut, la photo de son quartier ou de sa ville, marquée « Quartier » ou « Ville » sur la vignette pour qu'on ne la prenne pas pour le lieu lui-même), carte OpenStreetMap, et le bloc **À proximité** de chaque envie (restaurants, cafés, lieux à voir, bars autour de son adresse) alimenté gratuitement par OpenStreetMap, sans clé ni compte. Ce bloc n'a ni notes ni avis (OpenStreetMap n'en a pas) : chaque lieu a un lien « Avis » qui ouvre sa fiche dans Google Maps. Avec les clés Google :
- les envies, le programme et l'accueil affichent la **photo Google Maps** du lieu (Wikimedia reste le repli) ;
- « À proximité » passe aux données Google : notes, nombre d'avis, niveau de prix, seulement les lieux notés 4,0 et plus avec au moins 30 avis (et retombe sur OpenStreetMap si le budget du jour est atteint ou si Google refuse la clé) ;
- la page **Carte** utilise Google Maps (si Google refuse la clé, le site rebascule seul sur OpenStreetMap).

**Coût.** D'après la [grille tarifaire Google Maps Platform](https://developers.google.com/maps/billing/pricing) (consultée le 16/12/2026), chaque mois : 10 000 chargements de carte gratuits puis 7 $ les 1 000 ; 1 000 photos gratuites puis 7 $ les 1 000 ; 1 000 recherches « À proximité » gratuites puis 35 $ les 1 000. La recherche du lieu et la liste des photos d'un lieu ne sont pas facturées. Google précise que ces crédits gratuits vont évoluer (sans date) : recontrôle la grille avant de t'y fier. Google Cloud demande en pratique un compte de facturation avec carte bancaire pour créer des clés Maps Platform (à confirmer à la création du projet).

**Garde-fous à mettre en place** : dans Google Cloud, **Facturation** > **Budgets et alertes** (une alerte à 5 € par exemple), et **API et services** > **Quotas** pour plafonner les requêtes par jour de « Places API (New) » et de « Maps JavaScript API ». Côté site, un budget par voyage et par 24 h limite déjà les appels payants : 400 unités par défaut (une photo = 1, une recherche « À proximité » = 5), réglable avec `GOOGLE_PLACES_DAILY_UNITS`. Les photos ne sont jamais conservées (Google l'interdit) : elles sont redemandées à chaque rechargement de page, pour les seules vignettes visibles.

1. Sur console.cloud.google.com : crée un projet et rattache-lui la facturation.
2. **API et services** > **Bibliothèque** : active **Maps JavaScript API** et **Places API (New)** (pas l'ancienne « Places API »).
3. **API et services** > **Identifiants** > **Créer des identifiants** > **Clé API**, deux fois :
   - une clé **navigateur** : restriction d'application « Sites web » avec `https://ton-site.vercel.app/*` (ajoute `http://localhost:3000/*` pour tester chez toi), restriction d'API : Maps JavaScript API seulement. Elle sera visible dans le navigateur : c'est normal, la restriction par site la protège ;
   - une clé **serveur** : restriction d'API : Places API (New) seulement. Elle ne doit jamais commencer par `NEXT_PUBLIC_`.
4. (Facultatif) **Maps Platform** > **Gestion des cartes** : crée un identifiant de carte JavaScript (gratuit). Sans lui, le site utilise `DEMO_MAP_ID`, l'identifiant de démonstration de Google.
5. Dans Supabase (**SQL Editor**) : exécute `0014_places.sql`. Sans lui, les photos Google et « À proximité » restent éteintes (le site refuse d'appeler Google sans plafond).
6. Dans Vercel, ajoute les variables puis **Redeploy** (les variables `NEXT_PUBLIC_` sont figées à la construction du site) :
   - `GOOGLE_MAPS_API_KEY` : la clé serveur ;
   - `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` : la clé navigateur ;
   - `NEXT_PUBLIC_GOOGLE_MAP_ID` : l'identifiant de carte (facultatif) ;
   - `GOOGLE_PLACES_DAILY_UNITS` : le budget par voyage et par jour (facultatif, 400 par défaut).

## En cas de problème
Commence toujours par la page `/diagnostic` de ton site.
- « supabaseUrl is required » : une variable manque dans Vercel, ou elle a été ajoutée après le déploiement. Ajoute-la puis redéploie.
- « Invalid supabaseUrl » : l'URL doit être complète, par exemple `https://abcdefghijklmnopqrst.supabase.co`.
- « Invalid API key » : recopie la clé publique du bon projet, sans espace ni guillemets, puis redéploie.
- Avertissement « npm warn Unknown env config cache-dir » : sans importance.
- « permission denied for table … » : le fichier `0006_grants.sql` n'a pas été exécuté.
- « Connexion impossible » : l'option anonyme de l'étape 2.3 n'est pas activée.
- L'IA répond par une erreur : vérifie `GEMINI_API_KEY` et `GEMINI_MODEL` dans Vercel, puis redéploie. Un message « quota » veut dire que la limite gratuite du jour est atteinte : réessaie plus tard.
- Un participant a changé de téléphone ou vidé son navigateur : sur la page du voyage, depuis un appareil qui a encore l'accès, **Créer un lien de reconnexion**, à ouvrir sur le nouvel appareil.
- La carte reste en OpenStreetMap alors que la clé Google est renseignée : la clé navigateur est absente ou refusée (référent mal écrit, « Maps JavaScript API » non activée, facturation manquante). Ouvre la console du navigateur (F12) : Google y écrit la raison. Après tout changement de variable `NEXT_PUBLIC_`, redéploie.
- Les photos restent celles de Wikimedia, ou « À proximité » affiche une erreur : vérifie `GOOGLE_MAPS_API_KEY`, l'activation de « Places API (New) », la facturation, et que `0014_places.sql` a été exécuté. Les journaux de la route `/api/trips/.../places` (Vercel > Logs) donnent le message exact de Google. « Budget Google du jour atteint » : le plafond `GOOGLE_PLACES_DAILY_UNITS` est atteint, réessaie demain ou augmente-le.
