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
